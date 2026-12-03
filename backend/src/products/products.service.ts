import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { unlink } from 'node:fs/promises';
import { Prisma } from '../generated/prisma/client';
import { StockMovementType } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import type { StoreContext } from '../stores/store-access.guard';
import {
  AdjustStockDto,
  CreateCategoryDto,
  CreateProductDto,
  ImportProductsDto,
  ListProductsQuery,
  UpdateProductDto,
} from './dto/product.dto';
import {
  PRODUCT_IMAGE_URL_PREFIX,
  removeLocalProductImage,
} from './product-image';

const productInclude = {
  category: { select: { id: true, name: true } },
} as const;

const isUniqueError = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  // ---------------------------------------------------------------- products

  async list(ctx: StoreContext, query: ListProductsQuery) {
    const where: Prisma.ProductWhereInput = { storeId: ctx.storeId };
    if (!query.includeInactive) where.isActive = true;
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.q) {
      where.OR = [
        { name: { contains: query.q, mode: 'insensitive' } },
        { barcode: query.q },
      ];
    }
    if (query.lowStock) {
      where.lowStockLevel = { not: null };
      where.stockQty = { lte: this.prisma.product.fields.lowStockLevel };
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        include: productInclude,
        orderBy: { name: 'asc' },
        take: query.limit ?? 100,
        skip: query.offset ?? 0,
      }),
      this.prisma.product.count({ where }),
    ]);
    return { items, total };
  }

  /** Exact barcode match, for the scanner on the billing screen. */
  async findByBarcode(ctx: StoreContext, barcode: string) {
    const product = await this.prisma.product.findUnique({
      where: { storeId_barcode: { storeId: ctx.storeId, barcode } },
      include: productInclude,
    });
    if (!product || !product.isActive) {
      throw new NotFoundException('No product with this barcode');
    }
    return product;
  }

  async get(ctx: StoreContext, id: string) {
    const product = await this.prisma.product.findFirst({
      where: { id, storeId: ctx.storeId },
      include: productInclude,
    });
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  async create(ctx: StoreContext, userId: string, dto: CreateProductDto) {
    const { openingStock, ...data } = dto;
    if (data.categoryId) await this.assertCategory(ctx, data.categoryId);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const product = await tx.product.create({
          data: {
            ...data,
            gstRate: data.gstRate ?? undefined,
            unit: data.unit ?? undefined,
            storeId: ctx.storeId,
            stockQty: openingStock ?? 0,
          },
          include: productInclude,
        });
        if (openingStock) {
          await tx.stockMovement.create({
            data: {
              storeId: ctx.storeId,
              productId: product.id,
              userId,
              type: StockMovementType.OPENING,
              qtyChange: openingStock,
              balanceAfter: openingStock,
            },
          });
        }
        return product;
      });
    } catch (e) {
      if (isUniqueError(e)) {
        throw new ConflictException('Another product already has this barcode');
      }
      throw e;
    }
  }

  async update(ctx: StoreContext, id: string, dto: UpdateProductDto) {
    await this.get(ctx, id);
    if (dto.categoryId) await this.assertCategory(ctx, dto.categoryId);
    // null clears optional fields (barcode, MRP, ...) but these must stay set
    const required = [
      'name',
      'sellPrice',
      'unit',
      'gstRate',
      'isActive',
    ] as const;
    for (const key of required) {
      if (dto[key] === null)
        throw new BadRequestException(`${key} cannot be empty`);
    }
    try {
      return await this.prisma.product.update({
        where: { id },
        data: dto,
        include: productInclude,
      });
    } catch (e) {
      if (isUniqueError(e)) {
        throw new ConflictException('Another product already has this barcode');
      }
      throw e;
    }
  }

  async setImage(
    ctx: StoreContext,
    id: string,
    file: Express.Multer.File | undefined,
  ) {
    if (!file) throw new BadRequestException('Please choose an image file');
    try {
      const existing = await this.get(ctx, id);
      const imageUrl = `${PRODUCT_IMAGE_URL_PREFIX}${file.filename}`;
      const updated = await this.prisma.product.update({
        where: { id },
        data: { imageUrl },
        include: productInclude,
      });
      if (existing.imageUrl && existing.imageUrl !== imageUrl) {
        await removeLocalProductImage(existing.imageUrl);
      }
      return updated;
    } catch (e) {
      await unlink(file.path).catch(() => undefined);
      throw e;
    }
  }

  async removeImage(ctx: StoreContext, id: string) {
    const existing = await this.get(ctx, id);
    if (!existing.imageUrl) return existing;
    const updated = await this.prisma.product.update({
      where: { id },
      data: { imageUrl: null },
      include: productInclude,
    });
    await removeLocalProductImage(existing.imageUrl);
    return updated;
  }

  /**
   * Adds many products at once (from a CSV/Excel file). Categories are
   * matched by name and created if new. Rows whose barcode is already used
   * are skipped and reported back, so the file can be fixed and re-imported.
   */
  async import(ctx: StoreContext, userId: string, dto: ImportProductsDto) {
    const names = [
      ...new Set(
        dto.rows.map((r) => r.category).filter((c): c is string => !!c),
      ),
    ];
    if (names.length) {
      await this.prisma.category.createMany({
        data: names.map((name) => ({ storeId: ctx.storeId, name })),
        skipDuplicates: true,
      });
    }
    const categories = await this.prisma.category.findMany({
      where: { storeId: ctx.storeId, name: { in: names } },
    });
    const categoryId = new Map(categories.map((c) => [c.name, c.id]));

    const skipped: { row: number; name: string; reason: string }[] = [];
    let created = 0;
    const seenBarcodes = new Set<string>();

    for (const [i, row] of dto.rows.entries()) {
      const { category, ...data } = row;
      if (data.barcode) {
        if (seenBarcodes.has(data.barcode)) {
          skipped.push({
            row: i + 1,
            name: data.name,
            reason: 'Barcode repeated in the file',
          });
          continue;
        }
        seenBarcodes.add(data.barcode);
      }
      try {
        await this.create(ctx, userId, {
          ...data,
          categoryId: category ? categoryId.get(category) : undefined,
        });
        created++;
      } catch (e) {
        skipped.push({
          row: i + 1,
          name: data.name,
          reason:
            e instanceof ConflictException
              ? 'Barcode already used'
              : 'Could not save',
        });
      }
    }
    return { created, skipped };
  }

  // ------------------------------------------------------------------- stock

  async adjustStock(
    ctx: StoreContext,
    userId: string,
    id: string,
    dto: AdjustStockDto,
  ) {
    if (dto.qtyChange === 0)
      throw new BadRequestException('qtyChange cannot be 0');
    await this.get(ctx, id);
    return this.prisma.$transaction(async (tx) => {
      // Increment in the database, so two counters can't overwrite each other
      const product = await tx.product.update({
        where: { id },
        data: { stockQty: { increment: dto.qtyChange } },
        include: productInclude,
      });
      await tx.stockMovement.create({
        data: {
          storeId: ctx.storeId,
          productId: id,
          userId,
          type: StockMovementType.ADJUSTMENT,
          reason: dto.reason,
          note: dto.note,
          qtyChange: dto.qtyChange,
          balanceAfter: product.stockQty,
        },
      });
      return product;
    });
  }

  async movements(ctx: StoreContext, id: string) {
    await this.get(ctx, id);
    return this.prisma.stockMovement.findMany({
      where: { productId: id, storeId: ctx.storeId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        user: { select: { id: true, name: true } },
        sale: { select: { id: true, billNo: true } },
        purchase: { select: { id: true, purchaseNo: true } },
        saleReturn: { select: { id: true, returnNo: true } },
      },
    });
  }

  // -------------------------------------------------------------- categories

  listCategories(ctx: StoreContext) {
    return this.prisma.category.findMany({
      where: { storeId: ctx.storeId },
      orderBy: { name: 'asc' },
      include: { _count: { select: { products: true } } },
    });
  }

  async createCategory(ctx: StoreContext, dto: CreateCategoryDto) {
    try {
      return await this.prisma.category.create({
        data: { storeId: ctx.storeId, name: dto.name },
      });
    } catch (e) {
      if (isUniqueError(e))
        throw new ConflictException('This category already exists');
      throw e;
    }
  }

  async deleteCategory(ctx: StoreContext, id: string) {
    const { count } = await this.prisma.category.deleteMany({
      where: { id, storeId: ctx.storeId },
    });
    if (!count) throw new NotFoundException('Category not found');
  }

  private async assertCategory(ctx: StoreContext, id: string) {
    const found = await this.prisma.category.findFirst({
      where: { id, storeId: ctx.storeId },
      select: { id: true },
    });
    if (!found)
      throw new BadRequestException('Category not found in this shop');
  }
}

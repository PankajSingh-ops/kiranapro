import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  type AuthUser,
} from '../auth/decorators/current-user.decorator';
import { Role } from '../generated/prisma/enums';
import {
  CurrentStore,
  Roles,
  StoreAccessGuard,
  type StoreContext,
} from '../stores/store-access.guard';
import {
  AdjustStockDto,
  CreateCategoryDto,
  CreateProductDto,
  ImportProductsDto,
  ListProductsQuery,
  UpdateProductDto,
} from './dto/product.dto';
import { productImageMulterOptions } from './product-image';
import { ProductsService } from './products.service';

/** Anyone in the shop can look up products; owners and managers change them. */
@ApiTags('products')
@ApiBearerAuth()
@UseGuards(StoreAccessGuard)
@Controller('stores/:storeId')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get('products')
  list(@CurrentStore() store: StoreContext, @Query() query: ListProductsQuery) {
    return this.products.list(store, query);
  }

  @Get('products/barcode/:barcode')
  byBarcode(
    @CurrentStore() store: StoreContext,
    @Param('barcode') barcode: string,
  ) {
    return this.products.findByBarcode(store, barcode.trim());
  }

  @Get('products/:id')
  get(
    @CurrentStore() store: StoreContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.products.get(store, id);
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Post('products')
  create(
    @CurrentStore() store: StoreContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateProductDto,
  ) {
    return this.products.create(store, user.id, dto);
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Post('products/import')
  import(
    @CurrentStore() store: StoreContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: ImportProductsDto,
  ) {
    return this.products.import(store, user.id, dto);
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Patch('products/:id')
  update(
    @CurrentStore() store: StoreContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.products.update(store, id, dto);
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('image', productImageMulterOptions))
  @Post('products/:id/image')
  uploadImage(
    @CurrentStore() store: StoreContext,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.products.setImage(store, id, file);
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Delete('products/:id/image')
  removeImage(
    @CurrentStore() store: StoreContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.products.removeImage(store, id);
  }

  /** Add or remove stock by hand, with a reason (damage, wastage, ...). */
  @Roles(Role.OWNER, Role.MANAGER)
  @Post('products/:id/stock-adjustments')
  adjust(
    @CurrentStore() store: StoreContext,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdjustStockDto,
  ) {
    return this.products.adjustStock(store, user.id, id, dto);
  }

  /** Last 100 stock changes for a product */
  @Roles(Role.OWNER, Role.MANAGER)
  @Get('products/:id/stock-movements')
  movements(
    @CurrentStore() store: StoreContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.products.movements(store, id);
  }

  @Get('categories')
  categories(@CurrentStore() store: StoreContext) {
    return this.products.listCategories(store);
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Post('categories')
  createCategory(
    @CurrentStore() store: StoreContext,
    @Body() dto: CreateCategoryDto,
  ) {
    return this.products.createCategory(store, dto);
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @HttpCode(204)
  @Delete('categories/:id')
  async deleteCategory(
    @CurrentStore() store: StoreContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.products.deleteCategory(store, id);
  }
}

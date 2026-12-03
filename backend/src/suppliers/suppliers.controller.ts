import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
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
  CreateSupplierWithOpeningDto,
  ListSuppliersQuery,
  PaySupplierDto,
  UpdateSupplierDto,
} from './dto/supplier.dto';
import { SuppliersService } from './suppliers.service';

/** Suppliers and what the shop owes them. Owner or manager only. */
@ApiTags('suppliers')
@ApiBearerAuth()
@UseGuards(StoreAccessGuard)
@Roles(Role.OWNER, Role.MANAGER)
@Controller('stores/:storeId/suppliers')
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  @Get()
  list(@CurrentStore() store: StoreContext, @Query() q: ListSuppliersQuery) {
    return this.suppliers.list(store, q);
  }

  @Post()
  create(
    @CurrentStore() store: StoreContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateSupplierWithOpeningDto,
  ) {
    return this.suppliers.create(store, user.id, dto);
  }

  @Get(':id')
  get(
    @CurrentStore() store: StoreContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.suppliers.get(store, id);
  }

  @Patch(':id')
  update(
    @CurrentStore() store: StoreContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSupplierDto,
  ) {
    return this.suppliers.update(store, id, dto);
  }

  @Get(':id/ledger')
  ledger(
    @CurrentStore() store: StoreContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.suppliers.ledger(store, id);
  }

  @Post(':id/payments')
  pay(
    @CurrentStore() store: StoreContext,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PaySupplierDto,
  ) {
    return this.suppliers.pay(store, user.id, id, dto);
  }
}

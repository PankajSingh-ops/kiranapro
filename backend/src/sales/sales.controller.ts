import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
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
import { CancelSaleDto, CreateSaleDto, ListSalesQuery } from './dto/sale.dto';
import { SalesService } from './sales.service';

@ApiTags('sales')
@ApiBearerAuth()
@UseGuards(StoreAccessGuard)
@Controller('stores/:storeId/sales')
export class SalesController {
  constructor(private readonly sales: SalesService) {}

  /** Save a bill. Takes items out of stock. */
  @Post()
  create(
    @CurrentStore() store: StoreContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateSaleDto,
  ) {
    return this.sales.create(store, user.id, dto);
  }

  /** Bills in a date range (India time). Cashiers see only their own. */
  @Get()
  list(
    @CurrentStore() store: StoreContext,
    @CurrentUser() user: AuthUser,
    @Query() query: ListSalesQuery,
  ) {
    return this.sales.list(store, user.id, query);
  }

  @Get(':id')
  get(
    @CurrentStore() store: StoreContext,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.sales.get(store, user.id, id);
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Post(':id/cancel')
  cancel(
    @CurrentStore() store: StoreContext,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelSaleDto,
  ) {
    return this.sales.cancel(store, user.id, id, dto);
  }
}

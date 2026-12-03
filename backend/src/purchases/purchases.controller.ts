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
import {
  CancelPurchaseDto,
  CreatePurchaseDto,
  ListPurchasesQuery,
} from './dto/purchase.dto';
import { PurchasesService } from './purchases.service';

/** Purchase bills (stock received). Owner or manager only. */
@ApiTags('purchases')
@ApiBearerAuth()
@UseGuards(StoreAccessGuard)
@Roles(Role.OWNER, Role.MANAGER)
@Controller('stores/:storeId/purchases')
export class PurchasesController {
  constructor(private readonly purchases: PurchasesService) {}

  @Post()
  create(
    @CurrentStore() store: StoreContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePurchaseDto,
  ) {
    return this.purchases.create(store, user.id, dto);
  }

  @Get()
  list(@CurrentStore() store: StoreContext, @Query() q: ListPurchasesQuery) {
    return this.purchases.list(store, q);
  }

  @Get(':id')
  get(
    @CurrentStore() store: StoreContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.purchases.get(store, id);
  }

  @Post(':id/cancel')
  cancel(
    @CurrentStore() store: StoreContext,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelPurchaseDto,
  ) {
    return this.purchases.cancel(store, user.id, id, dto);
  }
}

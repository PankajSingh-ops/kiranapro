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
import { CustomersService } from './customers.service';
import {
  AdjustBalanceDto,
  CreateCustomerWithOpeningDto,
  ListCustomersQuery,
  ReceivePaymentDto,
  UpdateCustomerDto,
} from './dto/customer.dto';

/**
 * Customers and their udhaar khata. Cashiers can look up and add customers
 * and take payments at the counter; only owners and managers change credit
 * limits or correct balances.
 */
@ApiTags('customers')
@ApiBearerAuth()
@UseGuards(StoreAccessGuard)
@Controller('stores/:storeId/customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  list(@CurrentStore() store: StoreContext, @Query() q: ListCustomersQuery) {
    return this.customers.list(store, q);
  }

  @Post()
  create(
    @CurrentStore() store: StoreContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateCustomerWithOpeningDto,
  ) {
    if (store.role === Role.CASHIER) {
      // A cashier can add a customer at the counter, but not set their limit
      // or say they already owe money
      delete dto.creditLimit;
      delete dto.openingBalance;
    }
    return this.customers.create(store, user.id, dto);
  }

  @Get(':id')
  get(
    @CurrentStore() store: StoreContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.customers.get(store, id);
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Patch(':id')
  update(
    @CurrentStore() store: StoreContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCustomerDto,
  ) {
    return this.customers.update(store, id, dto);
  }

  /** The udhaar khata, newest first */
  @Get(':id/ledger')
  ledger(
    @CurrentStore() store: StoreContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.customers.ledger(store, id);
  }

  @Post(':id/payments')
  receive(
    @CurrentStore() store: StoreContext,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReceivePaymentDto,
  ) {
    return this.customers.receivePayment(store, user.id, id, dto);
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Post(':id/adjustments')
  adjust(
    @CurrentStore() store: StoreContext,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdjustBalanceDto,
  ) {
    return this.customers.adjust(store, user.id, id, dto);
  }
}

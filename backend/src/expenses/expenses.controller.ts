import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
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
import { CreateExpenseDto, ListExpensesQuery } from './dto/expense.dto';
import { ExpensesService } from './expenses.service';

/**
 * Shop expenses. Anyone can record one (a cashier paying for tea from the
 * drawer); only owners and managers delete.
 */
@ApiTags('expenses')
@ApiBearerAuth()
@UseGuards(StoreAccessGuard)
@Controller('stores/:storeId/expenses')
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Post()
  create(
    @CurrentStore() store: StoreContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateExpenseDto,
  ) {
    return this.expenses.create(store, user.id, dto);
  }

  @Get()
  list(
    @CurrentStore() store: StoreContext,
    @CurrentUser() user: AuthUser,
    @Query() q: ListExpensesQuery,
  ) {
    return this.expenses.list(store, user.id, q);
  }

  @Get('categories')
  categories(@CurrentStore() store: StoreContext) {
    return this.expenses.categories(store);
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentStore() store: StoreContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.expenses.remove(store, id);
  }
}

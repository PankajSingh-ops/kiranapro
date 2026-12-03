import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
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
import { CashBookService } from './cashbook.service';
import {
  CashBookQuery,
  CloseDayDto,
  CreateCashEntryDto,
} from './dto/cashbook.dto';

/** Daily cash book. Owner or manager only. */
@ApiTags('cash book')
@ApiBearerAuth()
@UseGuards(StoreAccessGuard)
@Roles(Role.OWNER, Role.MANAGER)
@Controller('stores/:storeId/cashbook')
export class CashBookController {
  constructor(private readonly cash: CashBookService) {}

  /** Opening cash, every cash movement, expected and counted closing */
  @Get()
  day(@CurrentStore() store: StoreContext, @Query() q: CashBookQuery) {
    return this.cash.day(store, q.date);
  }

  /** Cash put in or taken out of the drawer by hand */
  @Post('entries')
  addEntry(
    @CurrentStore() store: StoreContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateCashEntryDto,
  ) {
    return this.cash.addEntry(store, user.id, dto);
  }

  @Delete('entries/:id')
  @HttpCode(204)
  removeEntry(
    @CurrentStore() store: StoreContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.cash.removeEntry(store, id);
  }

  /** Record the cash counted at closing (again to correct it) */
  @Put('closing')
  close(
    @CurrentStore() store: StoreContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: CloseDayDto,
  ) {
    return this.cash.close(store, user.id, dto);
  }
}

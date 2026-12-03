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
import { CreateReturnDto, ListReturnsQuery } from './dto/sale.dto';
import { ReturnsService } from './returns.service';

/** Customer returns. Owner or manager only, like cancelling a bill. */
@ApiTags('returns')
@ApiBearerAuth()
@UseGuards(StoreAccessGuard)
@Roles(Role.OWNER, Role.MANAGER)
@Controller('stores/:storeId')
export class ReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  /** Take back items from a bill and refund them */
  @Post('sales/:saleId/returns')
  create(
    @CurrentStore() store: StoreContext,
    @CurrentUser() user: AuthUser,
    @Param('saleId', ParseUUIDPipe) saleId: string,
    @Body() dto: CreateReturnDto,
  ) {
    return this.returns.create(store, user.id, saleId, dto);
  }

  @Get('returns')
  list(@CurrentStore() store: StoreContext, @Query() q: ListReturnsQuery) {
    return this.returns.list(store, q);
  }

  @Get('returns/:id')
  get(
    @CurrentStore() store: StoreContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.returns.get(store, id);
  }
}

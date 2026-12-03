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
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  type AuthUser,
} from '../auth/decorators/current-user.decorator';
import { Role } from '../generated/prisma/enums';
import {
  AddMemberDto,
  CreateStoreDto,
  UpdateMemberDto,
  UpdateStoreDto,
} from './dto/store.dto';
import {
  CurrentStore,
  Roles,
  StoreAccessGuard,
  type StoreContext,
} from './store-access.guard';
import { StoresService } from './stores.service';

@ApiTags('stores')
@ApiBearerAuth()
@Controller('stores')
export class StoresController {
  constructor(private readonly stores: StoresService) {}

  /** Create a new store. You become its owner. */
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateStoreDto) {
    return this.stores.create(user.id, dto);
  }

  /** Stores you work in, with your role in each. */
  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.stores.listForUser(user.id);
  }

  @UseGuards(StoreAccessGuard)
  @Get(':storeId')
  get(@CurrentStore() store: StoreContext) {
    return this.stores.get(store);
  }

  @UseGuards(StoreAccessGuard)
  @Roles(Role.OWNER)
  @Patch(':storeId')
  update(@CurrentStore() store: StoreContext, @Body() dto: UpdateStoreDto) {
    return this.stores.update(store, dto);
  }

  @UseGuards(StoreAccessGuard)
  @Roles(Role.OWNER, Role.MANAGER)
  @Get(':storeId/members')
  members(@CurrentStore() store: StoreContext) {
    return this.stores.listMembers(store);
  }

  /** Add a manager or cashier. Managers may add cashiers only. */
  @UseGuards(StoreAccessGuard)
  @Roles(Role.OWNER, Role.MANAGER)
  @Post(':storeId/members')
  addMember(@CurrentStore() store: StoreContext, @Body() dto: AddMemberDto) {
    return this.stores.addMember(store, dto);
  }

  @UseGuards(StoreAccessGuard)
  @Roles(Role.OWNER)
  @Patch(':storeId/members/:memberId')
  updateMember(
    @CurrentStore() store: StoreContext,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Body() dto: UpdateMemberDto,
  ) {
    return this.stores.updateMember(store, memberId, dto);
  }

  @UseGuards(StoreAccessGuard)
  @Roles(Role.OWNER)
  @HttpCode(204)
  @Delete(':storeId/members/:memberId')
  async removeMember(
    @CurrentStore() store: StoreContext,
    @Param('memberId', ParseUUIDPipe) memberId: string,
  ) {
    await this.stores.removeMember(store, memberId);
  }
}

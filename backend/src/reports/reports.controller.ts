import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { Role } from '../generated/prisma/enums';
import {
  CurrentStore,
  Roles,
  StoreAccessGuard,
  type StoreContext,
} from '../stores/store-access.guard';
import { ReportsService } from './reports.service';

class RangeQuery {
  /** First day, YYYY-MM-DD (India time). Default today. */
  @IsOptional()
  @IsString()
  from?: string;

  /** Last day, inclusive. Default same as from. */
  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

class SlowQuery {
  /** Not sold in this many days. Default 30. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(7)
  @Max(365)
  days?: number;
}

@ApiTags('reports')
@ApiBearerAuth()
@UseGuards(StoreAccessGuard)
@Roles(Role.OWNER, Role.MANAGER)
@Controller('stores/:storeId/reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('summary')
  summary(@CurrentStore() store: StoreContext, @Query() q: RangeQuery) {
    return this.reports.summary(store, q.from, q.to);
  }

  @Get('profit-loss')
  profitLoss(@CurrentStore() store: StoreContext, @Query() q: RangeQuery) {
    return this.reports.profitLoss(store, q.from, q.to);
  }

  @Get('udhaar')
  udhaar(@CurrentStore() store: StoreContext) {
    return this.reports.udhaar(store);
  }

  @Get('slow-moving')
  slowMoving(@CurrentStore() store: StoreContext, @Query() q: SlowQuery) {
    return this.reports.slowMoving(store, q.days);
  }

  @Get('top-items')
  topItems(@CurrentStore() store: StoreContext, @Query() q: RangeQuery) {
    return this.reports.topItems(store, q.from, q.to, q.limit);
  }
}

import { Module } from '@nestjs/common';
import { StoresModule } from '../stores/stores.module';
import { ReturnsController } from './returns.controller';
import { ReturnsService } from './returns.service';
import { SalesController } from './sales.controller';
import { SalesService } from './sales.service';

@Module({
  imports: [StoresModule],
  controllers: [SalesController, ReturnsController],
  providers: [SalesService, ReturnsService],
})
export class SalesModule {}

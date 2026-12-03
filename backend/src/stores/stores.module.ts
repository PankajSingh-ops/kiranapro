import { Module } from '@nestjs/common';
import { StoresController } from './stores.controller';
import { StoresService } from './stores.service';
import { StoreAccessGuard } from './store-access.guard';

@Module({
  controllers: [StoresController],
  providers: [StoresService, StoreAccessGuard],
  exports: [StoreAccessGuard],
})
export class StoresModule {}

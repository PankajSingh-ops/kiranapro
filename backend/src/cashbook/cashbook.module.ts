import { Module } from '@nestjs/common';
import { StoresModule } from '../stores/stores.module';
import { CashBookController } from './cashbook.controller';
import { CashBookService } from './cashbook.service';

@Module({
  imports: [StoresModule],
  controllers: [CashBookController],
  providers: [CashBookService],
})
export class CashBookModule {}

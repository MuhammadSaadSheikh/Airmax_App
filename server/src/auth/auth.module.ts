import { Module } from '@nestjs/common';
import { ExternalModule } from '../integrations/external/external.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  imports: [ExternalModule],
  controllers: [AuthController],
  providers: [AuthService],
})
export class AuthModule {}

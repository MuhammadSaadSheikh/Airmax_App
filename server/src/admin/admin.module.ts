import { Module } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { ComplaintsModule } from '../complaints/complaints.module';
import { PackagesModule } from '../packages/packages.module';
import { AdminController } from './admin.controller';
import { AdminRepository } from './admin.repository';
import { AdminService } from './admin.service';

@Module({
  imports: [PackagesModule, ComplaintsModule],
  controllers: [AdminController],
  providers: [AdminRepository, AdminService, JwtAuthGuard, RolesGuard],
})
export class AdminModule {}

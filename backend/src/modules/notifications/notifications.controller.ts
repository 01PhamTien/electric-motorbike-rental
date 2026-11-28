import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtUser } from '../../common/interfaces/jwt-user.interface';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { NotificationsService } from './notifications.service';
import { RegisterPushDeviceDto, UnregisterPushDeviceDto } from './dto';

@ApiTags('Notifications')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}
  @Get() list(@CurrentUser() user: JwtUser) { return this.service.listMine(user.sub); }
  @Get('unread-count') unreadCount(@CurrentUser() user: JwtUser) { return this.service.unreadCount(user.sub); }
  @Patch('read-all') markAllRead(@CurrentUser() user: JwtUser) { return this.service.markAllRead(user.sub); }
  @Patch(':id/read') markRead(@CurrentUser() user: JwtUser, @Param('id', ParseIntPipe) id: number) { return this.service.markRead(user.sub, id); }
  @Post('devices/register') registerDevice(@CurrentUser() user: JwtUser, @Body() dto: RegisterPushDeviceDto) {
    return this.service.registerDevice(user.sub, dto.expoPushToken, dto.deviceName);
  }
  @Post('devices/unregister') unregisterDevice(@CurrentUser() user: JwtUser, @Body() dto: UnregisterPushDeviceDto) {
    return this.service.unregisterDevice(user.sub, dto.expoPushToken);
  }
}

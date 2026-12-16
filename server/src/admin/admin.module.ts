import {
  Body,
  Controller,
  Delete,
  Get,
  Module,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AdminGuard, AdminUser } from './admin.guard';
import { AdminService, UploadedFile as Upload } from './admin.service';

type AdminReq = { admin: AdminUser };
type Json = Record<string, unknown>;

/**
 * Management panel API (/api/admin/*). Every route needs an admin account; every change
 * is written to admin_logs. Bodies are plain JSON checked by AdminService.
 */
@Controller('admin')
@UseGuards(AdminGuard)
export class AdminController {
  constructor(private admin: AdminService) {}

  @Get('me')
  me(@Req() req: AdminReq) {
    return req.admin;
  }

  @Get('stats')
  stats() {
    return this.admin.stats();
  }

  // players
  @Get('users')
  users(@Query('q') q = '', @Query('page') page = '1', @Query('filter') filter = '') {
    return this.admin.users(String(q), Number(page) || 1, String(filter));
  }

  @Get('users/:id')
  user(@Param('id', ParseIntPipe) id: number) {
    return this.admin.user(id);
  }

  @Post('users/:id/coins')
  coins(@Req() req: AdminReq, @Param('id', ParseIntPipe) id: number, @Body() b: Json) {
    return this.admin.adjustCurrency(req.admin, id, 'coins', b.amount, b.note);
  }

  @Post('users/:id/gems')
  gems(@Req() req: AdminReq, @Param('id', ParseIntPipe) id: number, @Body() b: Json) {
    return this.admin.adjustCurrency(req.admin, id, 'gems', b.amount, b.note);
  }

  @Post('users/:id/energy')
  energy(@Req() req: AdminReq, @Param('id', ParseIntPipe) id: number, @Body() b: Json) {
    return this.admin.setEnergy(req.admin, id, b.energy);
  }

  @Post('users/:id/ban')
  ban(@Req() req: AdminReq, @Param('id', ParseIntPipe) id: number, @Body() b: Json) {
    return this.admin.ban(req.admin, id, b.reason);
  }

  @Post('users/:id/unban')
  unban(@Req() req: AdminReq, @Param('id', ParseIntPipe) id: number) {
    return this.admin.unban(req.admin, id);
  }

  @Post('users/:id/role')
  role(@Req() req: AdminReq, @Param('id', ParseIntPipe) id: number, @Body() b: Json) {
    return this.admin.setRole(req.admin, id, b.role);
  }

  @Post('users/:id/items')
  grant(@Req() req: AdminReq, @Param('id', ParseIntPipe) id: number, @Body() b: Json) {
    return this.admin.grantItem(req.admin, id, b.itemId);
  }

  @Delete('users/:id/items/:itemId')
  revoke(@Req() req: AdminReq, @Param('id', ParseIntPipe) id: number, @Param('itemId') itemId: string) {
    return this.admin.revokeItem(req.admin, id, itemId);
  }

  // market items
  @Get('items')
  items() {
    return this.admin.items();
  }

  @Post('items')
  createItem(@Req() req: AdminReq, @Body() b: Json) {
    return this.admin.createItem(req.admin, b);
  }

  @Put('items/:id')
  updateItem(@Req() req: AdminReq, @Param('id') id: string, @Body() b: Json) {
    return this.admin.updateItem(req.admin, id, b);
  }

  @Post('items/bulk')
  bulkItems(@Req() req: AdminReq, @Body() b: Json) {
    return this.admin.bulkItems(req.admin, b);
  }

  @Post('items/delete')
  deleteItems(@Req() req: AdminReq, @Body() b: Json) {
    return this.admin.deleteItems(req.admin, b);
  }

  @Post('items/:id/release')
  releaseItem(@Req() req: AdminReq, @Param('id') id: string) {
    return this.admin.releaseItem(req.admin, id);
  }

  // live settings
  @Get('live')
  live() {
    return this.admin.liveAll();
  }

  @Put('live/:key')
  saveLive(@Req() req: AdminReq, @Param('key') key: string, @Body() b: Json) {
    return this.admin.saveLive(req.admin, key, b.value);
  }

  @Post('live/:key/reset')
  resetLive(@Req() req: AdminReq, @Param('key') key: string) {
    return this.admin.resetLive(req.admin, key);
  }

  // campaigns
  @Get('campaigns')
  campaigns() {
    return this.admin.campaigns();
  }

  @Post('campaigns')
  createCampaign(@Req() req: AdminReq, @Body() b: Json) {
    return this.admin.createCampaign(req.admin, b);
  }

  @Put('campaigns/:id')
  updateCampaign(@Req() req: AdminReq, @Param('id', ParseIntPipe) id: number, @Body() b: Json) {
    return this.admin.updateCampaign(req.admin, id, b);
  }

  @Delete('campaigns/:id')
  deleteCampaign(@Req() req: AdminReq, @Param('id', ParseIntPipe) id: number) {
    return this.admin.deleteCampaign(req.admin, id);
  }

  // translations
  @Get('translations/:lang')
  translations(@Param('lang') lang: string) {
    return this.admin.translations(lang);
  }

  @Put('translations/:lang')
  saveTranslations(@Req() req: AdminReq, @Param('lang') lang: string, @Body() b: Json) {
    return this.admin.saveTranslations(req.admin, lang, b.entries);
  }

  // images
  @Get('assets')
  assets() {
    return this.admin.assets();
  }

  @Post('assets')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 3 * 1024 * 1024, files: 1 } }))
  upload(@Req() req: AdminReq, @UploadedFile() file: Upload | undefined, @Body() b: Json) {
    return this.admin.upload(req.admin, file, b.label);
  }

  @Delete('assets/:id')
  deleteAsset(@Req() req: AdminReq, @Param('id', ParseIntPipe) id: number) {
    return this.admin.deleteAsset(req.admin, id);
  }

  // purchases
  @Get('purchases')
  purchases(@Query('status') status = '', @Query('page') page = '1') {
    return this.admin.purchases(String(status), Number(page) || 1);
  }

  @Post('purchases/:id/refund')
  refund(@Req() req: AdminReq, @Param('id') id: string) {
    return this.admin.refund(req.admin, id);
  }

  // log
  @Get('logs')
  logs(@Query('page') page = '1', @Query('action') action = '') {
    return this.admin.logs(Number(page) || 1, String(action));
  }
}

@Module({ controllers: [AdminController], providers: [AdminService, AdminGuard] })
export class AdminModule {}

import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import type { AuthUser } from 'src/common/auth/auth-user.type';
import {
  ChatKnowledgeCategory,
  ChatKnowledgeEntryType,
  ChatKnowledgeStatus,
} from 'generated/prisma/client';
import { KnowledgeBaseService } from './knowledge-base.service';

@ApiTags('Chat knowledge base')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles('ADMIN')
@Controller('chat/admin/chat-knowledge')
export class KnowledgeBaseController {
  constructor(private readonly knowledgeBase: KnowledgeBaseService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách FAQ và chính sách dành cho Chat AI' })
  list(
    @Query('q') q?: string,
    @Query('entryType') entryType?: string,
    @Query('category') category?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    if (q !== undefined && q.length > 200)
      throw new BadRequestException('Từ khóa tìm kiếm không được vượt quá 200 ký tự.');
    return this.knowledgeBase.list({
      q,
      entryType: this.enumFilter(entryType, Object.values(ChatKnowledgeEntryType), 'Loại nội dung'),
      category: this.enumFilter(category, Object.values(ChatKnowledgeCategory), 'Chủ đề'),
      status: this.enumFilter(status, Object.values(ChatKnowledgeStatus), 'Trạng thái'),
      page: this.numberFilter(page, 'page'),
      limit: this.numberFilter(limit, 'limit'),
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết FAQ hoặc chính sách' })
  async get(@Param('id') id: string) {
    const entry = await this.knowledgeBase.get(id);
    if (!entry) throw new NotFoundException('Không tìm thấy nội dung FAQ/chính sách.');
    return entry;
  }

  @Post()
  @ApiOperation({ summary: 'Tạo FAQ hoặc chính sách' })
  create(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.knowledgeBase.create(body, user.userId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Cập nhật hoặc lưu trữ FAQ/chính sách' })
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    return this.knowledgeBase.update(id, body, user.userId);
  }

  private enumFilter<T extends string>(value: string | undefined, options: readonly T[], label: string) {
    if (value === undefined || value === '') return undefined;
    if (!options.includes(value as T)) throw new BadRequestException(`${label} không hợp lệ.`);
    return value as T;
  }

  private numberFilter(value: string | undefined, label: 'page' | 'limit') {
    if (value === undefined || value === '') return undefined;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 1)
      throw new BadRequestException(`Tham số ${label} phải là số nguyên dương.`);
    return parsed;
  }
}

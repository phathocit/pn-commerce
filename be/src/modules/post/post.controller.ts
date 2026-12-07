import {
  Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { ROLE } from 'src/common/constants/role.constant';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import type { AuthUser } from 'src/common/auth/auth-user.type';
import { PostKind, PostStatus } from 'src/../generated/prisma/client';
import { PostService } from './post.service';
import { SavePostDto, SavePostTaxonomyDto } from './dto/post.dto';
import { PublicProductCatalogRateLimitGuard } from '../product/public-product-catalog-rate-limit.guard';

@ApiTags('Content - Posts')
@Controller()
export class PostController {
  constructor(private readonly posts: PostService) {}

  @Get('posts')
  @UseGuards(PublicProductCatalogRateLimitGuard)
  @ApiOperation({ summary: 'Danh sách bài viết công khai' })
  publicList(@Query('q') q?: string, @Query('category') category?: string, @Query('tag') tag?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.posts.publicList({ q, category, tag, page: Number(page), limit: Number(limit) });
  }

  @Get('posts/categories')
  @UseGuards(PublicProductCatalogRateLimitGuard)
  publicCategories() { return this.posts.listCategories(false); }

  @Get('posts/tags')
  @UseGuards(PublicProductCatalogRateLimitGuard)
  publicTags() { return this.posts.listPublicTags(); }

  @Get('posts/sitemap')
  @UseGuards(PublicProductCatalogRateLimitGuard)
  publicSitemap() { return this.posts.sitemapArticles(); }

  @Get('posts/:slug')
  @UseGuards(PublicProductCatalogRateLimitGuard)
  @ApiOperation({ summary: 'Chi tiết ARTICLE công khai theo slug' })
  publicArticle(@Param('slug') slug: string) { return this.posts.publicArticle(slug); }

  @Get('admin/posts/options')
  @UseGuards(AccessTokenGuard, RolesGuard) @Roles(ROLE.ADMIN) @ApiBearerAuth()
  options() { return this.posts.options(); }

  @Get('admin/posts/product-options')
  @UseGuards(AccessTokenGuard, RolesGuard) @Roles(ROLE.ADMIN) @ApiBearerAuth()
  productOptions(@Query('q') query?: string) { return this.posts.searchProductOptions(query); }

  @Get('admin/posts')
  @UseGuards(AccessTokenGuard, RolesGuard) @Roles(ROLE.ADMIN) @ApiBearerAuth()
  adminList(@Query('q') q?: string, @Query('kind') kind?: PostKind, @Query('status') status?: PostStatus, @Query('categoryId') categoryId?: string, @Query('fromDate') fromDate?: string, @Query('toDate') toDate?: string, @Query('dateField') dateField?: 'updatedAt' | 'publishedAt', @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.posts.listAdmin({ q, kind, status, categoryId, fromDate, toDate, dateField, page: Number(page), limit: Number(limit) });
  }

  @Post('admin/posts')
  @UseGuards(AccessTokenGuard, RolesGuard) @Roles(ROLE.ADMIN) @ApiBearerAuth()
  create(@CurrentUser() user: AuthUser, @Body() dto: SavePostDto) { return this.posts.save(undefined, dto, user.userId); }

  @Get('admin/posts/:id')
  @UseGuards(AccessTokenGuard, RolesGuard) @Roles(ROLE.ADMIN) @ApiBearerAuth()
  get(@Param('id') id: string) { return this.posts.getAdmin(id); }

  @Put('admin/posts/:id')
  @UseGuards(AccessTokenGuard, RolesGuard) @Roles(ROLE.ADMIN) @ApiBearerAuth()
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: SavePostDto) { return this.posts.save(id, dto, user.userId); }

  @Delete('admin/posts/:id')
  @UseGuards(AccessTokenGuard, RolesGuard) @Roles(ROLE.ADMIN) @ApiBearerAuth()
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) { return this.posts.softDelete(id, user.userId); }

  @Put('admin/catalog/products/:productId/main-post')
  @UseGuards(AccessTokenGuard, RolesGuard) @Roles(ROLE.ADMIN) @ApiBearerAuth()
  @ApiOperation({ summary: 'Gắn hoặc gỡ bài giới thiệu chính cho sản phẩm' })
  linkProductMainPost(@Param('productId') productId: string, @Body('postId') postId: string | null) {
    return this.posts.linkProductMainPost(productId, postId ?? null);
  }

  @Put('admin/catalog/products/:productId/intro-posts')
  @UseGuards(AccessTokenGuard, RolesGuard) @Roles(ROLE.ADMIN) @ApiBearerAuth()
  @ApiOperation({ summary: 'Chọn và sắp xếp nhiều bài giới thiệu cho sản phẩm' })
  linkProductIntroPosts(@CurrentUser() user: AuthUser, @Param('productId') productId: string, @Body('postIds') postIds: unknown) {
    return this.posts.linkProductIntroPosts(productId, postIds, user.userId);
  }

  @Get('admin/post-categories')
  @UseGuards(AccessTokenGuard, RolesGuard) @Roles(ROLE.ADMIN) @ApiBearerAuth()
  categories() { return this.posts.listCategories(true); }

  @Post('admin/post-categories')
  @UseGuards(AccessTokenGuard, RolesGuard) @Roles(ROLE.ADMIN) @ApiBearerAuth()
  createCategory(@CurrentUser() user: AuthUser, @Body() dto: SavePostTaxonomyDto) { return this.posts.saveCategory(undefined, dto, user.userId); }

  @Put('admin/post-categories/:id')
  @UseGuards(AccessTokenGuard, RolesGuard) @Roles(ROLE.ADMIN) @ApiBearerAuth()
  updateCategory(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: SavePostTaxonomyDto) { return this.posts.saveCategory(id, dto, user.userId); }

  @Delete('admin/post-categories/:id')
  @UseGuards(AccessTokenGuard, RolesGuard) @Roles(ROLE.ADMIN) @ApiBearerAuth()
  removeCategory(@CurrentUser() user: AuthUser, @Param('id') id: string) { return this.posts.deleteCategory(id, user.userId); }

  @Get('admin/post-tags')
  @UseGuards(AccessTokenGuard, RolesGuard) @Roles(ROLE.ADMIN) @ApiBearerAuth()
  tags() { return this.posts.listTags(); }

  @Post('admin/post-tags')
  @UseGuards(AccessTokenGuard, RolesGuard) @Roles(ROLE.ADMIN) @ApiBearerAuth()
  createTag(@CurrentUser() user: AuthUser, @Body() dto: SavePostTaxonomyDto) { return this.posts.saveTag(undefined, dto, user.userId); }

  @Put('admin/post-tags/:id')
  @UseGuards(AccessTokenGuard, RolesGuard) @Roles(ROLE.ADMIN) @ApiBearerAuth()
  updateTag(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: SavePostTaxonomyDto) { return this.posts.saveTag(id, dto, user.userId); }

  @Delete('admin/post-tags/:id')
  @UseGuards(AccessTokenGuard, RolesGuard) @Roles(ROLE.ADMIN) @ApiBearerAuth()
  removeTag(@CurrentUser() user: AuthUser, @Param('id') id: string) { return this.posts.deleteTag(id, user.userId); }
}

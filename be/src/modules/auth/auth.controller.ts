import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Put,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiConsumes } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';

import { AuthService } from './auth.service';
import { AuthCookieService } from './service/auth-cookie.service';

import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';

import { AccessTokenGuard } from 'src/common/guards/access-token.guard';

import { CurrentUser } from 'src/common/decorators/current-user.decorator';

import type { AuthUser } from 'src/common/auth/auth-user.type';

import { UnauthorizedAppException } from 'src/common/exceptions/app.exception';

import { ErrorCode } from 'src/common/constants/error-code.constant';
import { GoogleLoginDto } from './dto/google-login.dto';
import { getClientIp } from 'src/common/utils/client-ip.util';
import { MAX_SIZE } from '../storage/constants/storage-folder.enum';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly authCookieService: AuthCookieService,
  ) {}

  // ======================================================
  // REGISTER
  // ======================================================

  @Post('register')
  register(
    @Body()
    dto: RegisterDto,
    @Req()
    request: Request,
  ) {
    this.authCookieService.assertFrontendOrigin(request.header('origin'));
    return this.authService.register(dto, getClientIp(request));
  }

  // ======================================================
  // LOGIN
  // ======================================================

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body()
    dto: LoginDto,

    @Req()
    request: Request,

    @Res({
      passthrough: true,
    })
    response: Response,
  ) {
    this.authCookieService.assertFrontendOrigin(request.header('origin'));
    const userAgent = request.header('user-agent') ?? 'unknown';

    const ip = getClientIp(request);

    const result = await this.authService.login(dto, {
      ip,

      /**
       * LoginContext hiện đang dùng
       * field device.
       *
       * Sau này có thể rename thành
       * userAgent cho đúng nghĩa hơn.
       */
      device: userAgent,
    });

    this.authCookieService.setRefreshToken(response, result.refreshToken);

    return result.response;
  }

  // ======================================================
  // REFRESH
  // ======================================================

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req()
    request: Request,

    @Res({
      passthrough: true,
    })
    response: Response,
  ) {
    this.authCookieService.assertFrontendOrigin(request.header('origin'));
    const refreshToken =
      this.authCookieService.getRefreshTokenFromRequest(request);

    if (!refreshToken) {
      throw new UnauthorizedAppException(ErrorCode.AUTH_REFRESH_INVALID);
    }

    const result = await this.authService.refresh(refreshToken);

    /**
     * Refresh token mới có TTL bằng
     * absolute Redis session TTL còn lại.
     */
    this.authCookieService.setRefreshToken(
      response,
      result.refreshToken,
      result.refreshExpiresIn,
    );

    return result.response;
  }

  // ======================================================
  // LOGOUT
  // ======================================================

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @Req()
    request: Request,

    @Res({
      passthrough: true,
    })
    response: Response,
  ) {
    this.authCookieService.assertFrontendOrigin(request.header('origin'));
    const refreshToken =
      this.authCookieService.getRefreshTokenFromRequest(request);

    /**
     * Logout là idempotent.
     *
     * refreshToken null vẫn trả success.
     */
    const result = await this.authService.logout(refreshToken);

    /**
     * Luôn clear cookie phía browser.
     */
    this.authCookieService.clearRefreshToken(response);

    return result;
  }

  // ======================================================
  // ME
  // ======================================================

  @Get('me')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  getProfile(
    @CurrentUser()
    user: AuthUser,
  ) {
    return this.authService.getProfile(user.userId);
  }

  // ======================================================
  // UPDATE PROFILE
  // ======================================================

  @Patch('profile')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  updateProfile(
    @CurrentUser()
    user: AuthUser,

    @Body()
    dto: UpdateProfileDto,
  ) {
    return this.authService.updateProfile(user.userId, dto);
  }

  // ======================================================
  // AVATAR
  // ======================================================

  @Put('profile/avatar')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  @UseInterceptors(FileInterceptor('avatar', { limits: { fileSize: MAX_SIZE } }))
  @ApiConsumes('multipart/form-data')
  uploadAvatar(
    @CurrentUser()
    user: AuthUser,

    @UploadedFile()
    avatar?: Express.Multer.File,
  ) {
    return this.authService.uploadAvatar(user.userId, avatar);
  }

  @Delete('profile/avatar')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  deleteAvatar(
    @CurrentUser()
    user: AuthUser,
  ) {
    return this.authService.deleteAvatar(user.userId);
  }

  // ======================================================
  // FORGOT PASSWORD
  // ======================================================

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  forgotPassword(
    @Body()
    dto: ForgotPasswordDto,
    @Req()
    request: Request,
  ) {
    this.authCookieService.assertFrontendOrigin(request.header('origin'));
    return this.authService.forgotPassword(dto, getClientIp(request));
  }

  // ======================================================
  // RESET PASSWORD
  // ======================================================

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(
    @Req()
    request: Request,

    @Body()
    dto: ResetPasswordDto,
    @Res({
      passthrough: true,
    })
    response: Response,
  ) {
    this.authCookieService.assertFrontendOrigin(request.header('origin'));
    const result = await this.authService.resetPassword(dto);

    /**
     * Thu hồi và xóa refresh token cookie trên browser thực hiện reset.
     */
    this.authCookieService.clearRefreshToken(response);

    return result;
  }

  @Post('google')
  @HttpCode(HttpStatus.OK)
  async googleLogin(
    @Body()
    dto: GoogleLoginDto,

    @Req()
    request: Request,

    @Res({
      passthrough: true,
    })
    response: Response,
  ) {
    this.authCookieService.assertFrontendOrigin(request.header('origin'));
    const result = await this.authService.googleLogin(dto, {
      ip: getClientIp(request),

      device: request.header('user-agent') ?? 'unknown',
    });

    this.authCookieService.setRefreshToken(response, result.refreshToken);

    return result.response;
  }

  // ======================================================
  // CHANGE PASSWORD
  // ======================================================

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  async changePassword(
    @CurrentUser()
    user: AuthUser,

    @Req()
    request: Request,

    @Body()
    dto: ChangePasswordDto,

    @Res({
      passthrough: true,
    })
    response: Response,
  ) {
    this.authCookieService.assertFrontendOrigin(request.header('origin'));
    const result = await this.authService.changePassword(user.userId, dto);

    /**
     * Change Password success bắt buộc clear refresh cookie hiện tại.
     */
    this.authCookieService.clearRefreshToken(response);

    return result;
  }
}

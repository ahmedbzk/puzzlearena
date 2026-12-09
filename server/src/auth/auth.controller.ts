import { Throttle } from '@nestjs/throttler';
import { LIMIT } from '../common/throttle';
import { Body, Controller, Get, Headers, HttpCode, Ip, Post, UseGuards } from '@nestjs/common';
import { CodeDto, EmailDto, ForgotDto, LoginDto, PasswordDto, RegisterDto, ResetDto, SocialDto } from './auth.dto';
import { AuthGuard, AuthUser, CurrentUser } from './auth.guard';
import { AuthService } from './auth.service';
import { socialConfig, verifyFacebook, verifyGoogle } from './social';

/** Language for the e-mail text: the browser's, sent by the client as X-Lang. */
const langOf = (h?: string) => (h ?? 'tr').slice(0, 2).toLowerCase();

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  @Throttle(LIMIT.register)
  @Post('register')
  register(@Body() dto: RegisterDto, @Ip() ip: string, @Headers('x-lang') lang?: string) {
    return this.auth.register(dto, langOf(lang), ip);
  }

  @Throttle(LIMIT.login)
  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto, @Ip() ip: string) {
    return this.auth.login(dto, ip);
  }

  /** Which social buttons to show (client ids are public; null = off). */
  @Get('providers')
  providers() {
    return socialConfig();
  }

  @Throttle(LIMIT.login)
  @Post('google')
  @HttpCode(200)
  async google(@Body() dto: SocialDto, @Ip() ip: string) {
    return this.auth.socialLogin(await verifyGoogle(dto.token), dto.invite, ip);
  }

  @Throttle(LIMIT.login)
  @Post('facebook')
  @HttpCode(200)
  async facebook(@Body() dto: SocialDto, @Ip() ip: string) {
    return this.auth.socialLogin(await verifyFacebook(dto.token), dto.invite, ip);
  }

  /** "Şifremi unuttum", step 1: a code to the account's e-mail. */
  @Throttle(LIMIT.recover)
  @Post('forgot')
  @HttpCode(200)
  forgot(@Body() dto: ForgotDto, @Headers('x-lang') lang?: string) {
    return this.auth.forgot(dto, langOf(lang));
  }

  /** Step 2: code + new password → signed in. */
  @Throttle(LIMIT.recover)
  @Post('reset')
  @HttpCode(200)
  reset(@Body() dto: ResetDto, @Ip() ip: string) {
    return this.auth.reset(dto, ip);
  }

  @Throttle(LIMIT.recover)
  @Post('password')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  password(@CurrentUser() user: AuthUser, @Body() dto: PasswordDto) {
    return this.auth.changePassword(user.id, dto);
  }

  @Throttle(LIMIT.recover)
  @Post('email')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  email(@CurrentUser() user: AuthUser, @Body() dto: EmailDto, @Headers('x-lang') lang?: string) {
    return this.auth.setEmail(user.id, dto, langOf(lang));
  }

  @Throttle(LIMIT.recover)
  @Post('email/code')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  emailCode(@CurrentUser() user: AuthUser, @Headers('x-lang') lang?: string) {
    return this.auth.resendVerify(user.id, langOf(lang));
  }

  @Throttle(LIMIT.recover)
  @Post('email/verify')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  verify(@CurrentUser() user: AuthUser, @Body() dto: CodeDto) {
    return this.auth.verifyEmail(user.id, dto.code);
  }

  /** Welcome screen done (avatar and frame picked). */
  @Post('onboarded')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  onboarded(@CurrentUser() user: AuthUser) {
    return this.auth.finishOnboarding(user.id);
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }
}

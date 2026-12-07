import {
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request, Response } from 'express';
import { IntegrationSettingsService } from 'src/modules/integrations/integration-settings.service';
import { FacebookMessengerService } from './facebook-messenger.service';
import type { FbWebhookEntry } from './facebook-messenger.service';

type FacebookWebhookBody = {
  object?: string;
  entry?: Array<{ id?: string; messaging?: unknown[] }>;
};

@Controller('integrations/facebook')
export class FacebookWebhookController {
  constructor(
    private readonly integrations: IntegrationSettingsService,
    private readonly messenger: FacebookMessengerService,
  ) {}

  @Get('webhook')
  async verify(@Req() request: Request, @Res() response: Response) {
    const url = new URL(request.originalUrl, 'http://localhost');
    const mode = url.searchParams.get('hub.mode') ?? url.searchParams.get('hub_mode');
    const token = url.searchParams.get('hub.verify_token') ?? url.searchParams.get('hub_verify_token');
    const challenge = url.searchParams.get('hub.challenge') ?? url.searchParams.get('hub_challenge');
    if (mode !== 'subscribe' || !challenge || !(await this.integrations.verifyFacebookWebhook(token ?? undefined))) {
      throw new UnauthorizedException('Facebook webhook verification failed.');
    }
    await this.integrations.markFacebookWebhookVerified();
    return response.status(200).type('text/plain').send(challenge);
  }

  @Post('webhook')
  @HttpCode(200)
  async receive(@Req() request: RawBodyRequest<Request>) {
    const rawBody = request.rawBody;
    const signature = request.header('x-hub-signature-256');
    if (!rawBody || !(await this.integrations.verifyFacebookWebhookSignature(rawBody, signature))) {
      throw new UnauthorizedException('Facebook webhook signature is invalid.');
    }
    const body = request.body as FacebookWebhookBody;
    if (body?.object !== 'page' || !Array.isArray(body.entry)) {
      throw new UnauthorizedException('Unexpected Facebook webhook payload.');
    }
    const pageId = await this.integrations.facebookWebhookPageId();
    if (!pageId || body.entry.some((entry) => entry.id !== pageId)) {
      throw new UnauthorizedException('Facebook webhook Page does not match configuration.');
    }
    await this.messenger.processWebhook(body.entry as FbWebhookEntry[]);
    return { received: true };
  }
}

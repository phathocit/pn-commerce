import { Test, TestingModule } from '@nestjs/testing';
import { MailService } from './mail.service';
import { IntegrationSettingsService } from '../integrations/integration-settings.service';

describe('MailService', () => {
  let service: MailService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MailService,
        {
          provide: IntegrationSettingsService,
          useValue: {
            smtpSettings: () =>
              Promise.resolve({
                host: 'localhost',
                port: 1025,
                secure: false,
                user: 'test',
                password: 'test',
                from: 'Test <test@example.com>',
                updatedAt: new Date(0),
              }),
          },
        },
      ],
    }).compile();

    service = module.get<MailService>(MailService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});

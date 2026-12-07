import { Test, TestingModule } from '@nestjs/testing';
import { ProductTypeController } from './product-type.controller';

describe('ProductTypeController', () => {
  let controller: ProductTypeController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ProductTypeController],
    }).useMocker(() => ({})).compile();

    controller = module.get<ProductTypeController>(ProductTypeController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});

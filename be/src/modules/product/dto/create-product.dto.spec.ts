import { CreateProductSchema } from './create-product.dto';

describe('CreateProductSchema relatedProductIds', () => {
  const schema = CreateProductSchema.shape.relatedProductIds;

  it('allows up to six unique related products', () => {
    expect(schema.safeParse(['a', 'b', 'c', 'd', 'e', 'f']).success).toBe(true);
  });

  it('rejects duplicate ids and more than six products', () => {
    expect(schema.safeParse(['a', 'a']).success).toBe(false);
    expect(schema.safeParse(['a', 'b', 'c', 'd', 'e', 'f', 'g']).success).toBe(
      false,
    );
  });
});

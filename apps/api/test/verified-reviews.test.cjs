const { OrderStatus, PaymentStatus } = require('@prisma/client');
const { ReviewsService } = require('../src/reviews/reviews.service');

const dto = { orderId: 'order-1', targetType: 'model', rating: 4 };
const delivered = {
  buyerId: 'buyer-1', modelId: 'model-1', status: OrderStatus.DELIVERED,
  model: { designerId: 'designer-1' },
  isDemo: false, payment: { status: PaymentStatus.PAID },
};

function setup(order) {
  const db = {
    order: { findUnique: jest.fn().mockResolvedValue(order) },
    review: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn(), findMany: jest.fn() },
  };
  return { db, reviews: new ReviewsService(db) };
}

test.each([
  ['a demo order', { isDemo: true }],
  ['a simulated payment on a regular account', { payment: { status: PaymentStatus.SIMULATED_PAID } }],
  ['a delivery with no payment', { payment: null }],
  ['a refunded payment', { payment: { status: PaymentStatus.REFUNDED } }],
])('rejects a review for %s', async (_, fields) => {
  const { db, reviews } = setup({ ...delivered, ...fields });
  await expect(reviews.create('buyer-1', dto)).rejects.toThrow('Reviews require a real paid order');
  expect(db.review.create).not.toHaveBeenCalled();
});

test.each([
  ['designer', { model: { designerId: 'buyer-1' } }],
  ['printer', { printJob: { printerId: 'buyer-1' } }],
])('rejects a verified buyer reviewing an order they also served as %s', async (_, fields) => {
  const { db, reviews } = setup({ ...delivered, ...fields });
  await expect(reviews.create('buyer-1', dto)).rejects.toThrow('You cannot review an order you designed or manufactured.');
  expect(db.review.create).not.toHaveBeenCalled();
});

test('still accepts a review for the buyer of a real paid delivery', async () => {
  const { db, reviews } = setup(delivered);
  await reviews.create('buyer-1', dto);
  expect(db.review.create).toHaveBeenCalledWith({ data: {
    orderId: dto.orderId, reviewerId: 'buyer-1', modelId: 'model-1', targetType: 'model', rating: 4, comment: undefined,
  } });
});

test('public review listing filters historical simulated and unpaid reviews at the database', async () => {
  const { db, reviews } = setup(delivered);
  await reviews.listForModel('model-1');
  expect(db.review.findMany).toHaveBeenCalledWith({
    where: { modelId: 'model-1', targetType: 'model', order: {
      isDemo: false, status: 'DELIVERED', payment: { is: { status: 'PAID' } },
    } },
    orderBy: { createdAt: 'desc' },
  });
});

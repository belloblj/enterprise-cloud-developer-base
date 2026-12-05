// Unit tests for coupons_notification_sender. SNS is mocked, so no LocalStack needed.
const fs = require('fs');
const path = require('path');
const { mockClient } = require('aws-sdk-client-mock');
const { SNSClient, PublishCommand } = require('@aws-sdk/client-sns');
const { handler } = require('../index.js');
const sampleInput = require('../../../samples/t5_sample_notification_input_event.json');

// The expected message: the sample template, with the sample coupon filled in
const template = fs.readFileSync(
  path.join(__dirname, '../../../samples/t5_sample_notification_message.txt'), 'utf8')
  .replace(/\r\n/g, '\n')
  .trimEnd();
const expectedMessage = template
  .replace('<coupon-code>', sampleInput.coupon_code)
  .replace('<title>', sampleInput.title)
  .replace('<description>', sampleInput.description);

const snsMock = mockClient(SNSClient);

const apiGatewayEvent = (body) => ({
  resource: '/coupons/notification_sender',
  path: '/coupons/notification_sender',
  httpMethod: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

const published = () => snsMock.commandCalls(PublishCommand)[0].args[0].input;

beforeEach(() => {
  snsMock.reset();
  snsMock.on(PublishCommand).resolves({ MessageId: 'a1b2c3d4-0000-0000-0000-000000000000' });
});

describe('Coupon notification sender', () => {
  test('Should return success status with the message id', async () => {
    const response = await handler(apiGatewayEvent(sampleInput), null);

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toStrictEqual({
      status: 'success',
      messageId: 'a1b2c3d4-0000-0000-0000-000000000000',
    });
  });

  test('Should send the sample notification message, filled in', async () => {
    await handler(apiGatewayEvent(sampleInput), null);

    expect(published().Message).toBe(expectedMessage);
    expect(published().Message).toContain('Coupon code: SAVE20');
    expect(published().Message).not.toMatch(/<coupon-code>|<title>|<description>/);
  });

  test('Should use "A new coupon is available" as the subject', async () => {
    await handler(apiGatewayEvent(sampleInput), null);

    expect(published().Subject).toBe('A new coupon is available');
  });

  test('Should publish to the coupons topic with the coupon id attached', async () => {
    await handler(apiGatewayEvent(sampleInput), null);

    expect(published().TopicArn).toBe('arn:aws:sns:us-east-1:000000000000:coupons');
    expect(published().MessageAttributes.coupon_id.StringValue).toBe(sampleInput.coupon_id);
    expect(published().MessageAttributes.event_type.StringValue).toBe('coupon_created');
  });

  test('Should also accept the sample as the event itself', async () => {
    const response = await handler(sampleInput, null);

    expect(response.statusCode).toBe(200);
    expect(published().Message).toBe(expectedMessage);
  });

  test('Should copy "$" characters in coupon text as they are', async () => {
    await handler(apiGatewayEvent({ ...sampleInput, title: 'Save $50 & more $& $1' }), null);

    expect(published().Message).toContain('Title: Save $50 & more $& $1');
  });

  test('Should return 400 when a required field is missing', async () => {
    const { coupon_code: _ignored, ...noCode } = sampleInput;

    const response = await handler(apiGatewayEvent(noCode), null);

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).message).toContain('coupon_code');
    expect(snsMock.commandCalls(PublishCommand)).toHaveLength(0);
  });

  test('Should return 400 for a body that is not JSON', async () => {
    const response = await handler(apiGatewayEvent('{not json'), null);

    expect(response.statusCode).toBe(400);
  });

  test('Should return 500 when SNS fails', async () => {
    snsMock.on(PublishCommand).rejects(new Error('boom'));
    jest.spyOn(console, 'error').mockImplementation(() => {});

    const response = await handler(apiGatewayEvent(sampleInput), null);

    expect(response.statusCode).toBe(500);
  });
});

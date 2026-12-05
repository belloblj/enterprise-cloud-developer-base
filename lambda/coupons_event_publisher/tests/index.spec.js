// Unit tests for coupons_event_publisher. Kinesis is mocked, so no LocalStack needed.
const { mockClient } = require('aws-sdk-client-mock');
const { KinesisClient, PutRecordCommand } = require('@aws-sdk/client-kinesis');
const { handler } = require('../index.js');
const sampleInput = require('../../../samples/t5_sample_stream_input_event.json');
const sampleMessage = require('../../../samples/t5_sample_stream_message.json');

const kinesisMock = mockClient(KinesisClient);

const apiGatewayEvent = (body) => ({
  resource: '/coupons/event_publisher',
  path: '/coupons/event_publisher',
  httpMethod: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

const publishedRecord = () => kinesisMock.commandCalls(PutRecordCommand)[0].args[0].input;
const publishedMessage = () => JSON.parse(Buffer.from(publishedRecord().Data).toString());

beforeEach(() => {
  kinesisMock.reset();
  kinesisMock.on(PutRecordCommand).resolves({
    ShardId: 'shardId-000000000002',
    SequenceNumber: '49650000000000000000000000000000000000000000000000000002',
  });
});

describe('Coupon event publisher', () => {
  test('Should return success status with the shard and sequence number', async () => {
    const response = await handler(apiGatewayEvent(sampleInput), null);

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toStrictEqual({
      status: 'success',
      shardId: 'shardId-000000000002',
      sequenceNumber: '49650000000000000000000000000000000000000000000000000002',
    });
  });

  test('Should publish exactly the sample stream message', async () => {
    await handler(apiGatewayEvent(sampleInput), null);

    expect(publishedMessage()).toStrictEqual(sampleMessage);
    // Same field order as the sample file too
    expect(Object.keys(publishedMessage())).toStrictEqual(Object.keys(sampleMessage));
  });

  test('Should not include provider_id or campaign_id in the message', async () => {
    await handler(apiGatewayEvent(sampleInput), null);

    expect(publishedMessage()).not.toHaveProperty('provider_id');
    expect(publishedMessage()).not.toHaveProperty('campaign_id');
  });

  test('Should publish to the coupons stream, partitioned by coupon_id', async () => {
    await handler(apiGatewayEvent(sampleInput), null);

    expect(publishedRecord().StreamName).toBe('coupons');
    expect(publishedRecord().PartitionKey).toBe(sampleInput.coupon_id);
  });

  test('Should also accept the sample as the event itself', async () => {
    const response = await handler(sampleInput, null);

    expect(response.statusCode).toBe(200);
    expect(publishedMessage()).toStrictEqual(sampleMessage);
  });

  test('Should return 400 when coupon_id is missing', async () => {
    const { coupon_id: _ignored, ...noId } = sampleInput;

    const response = await handler(apiGatewayEvent(noId), null);

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).message).toContain('coupon_id');
    expect(kinesisMock.commandCalls(PutRecordCommand)).toHaveLength(0);
  });

  test('Should return 400 when event_id or event_type is missing', async () => {
    const response = await handler(apiGatewayEvent({ coupon_id: 'abc' }), null);

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).message).toContain('event_id');
  });

  test('Should return 400 for a body that is not JSON', async () => {
    const response = await handler(apiGatewayEvent('{not json'), null);

    expect(response.statusCode).toBe(400);
  });

  test('Should return 500 when Kinesis fails', async () => {
    kinesisMock.on(PutRecordCommand).rejects(new Error('boom'));
    jest.spyOn(console, 'error').mockImplementation(() => {});

    const response = await handler(apiGatewayEvent(sampleInput), null);

    expect(response.statusCode).toBe(500);
  });
});

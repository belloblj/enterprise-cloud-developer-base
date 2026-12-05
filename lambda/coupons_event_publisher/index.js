// coupons_event_publisher
// POST /coupons/event_publisher
//
// Receives a coupon event from API Gateway (samples/t5_sample_stream_input_event.json)
// and publishes it to the "coupons" Kinesis stream, shaped like
// samples/t5_sample_stream_message.json: the same event, without the
// provider_id and campaign_id fields.
//
// The coupon_id is the partition key, so every event for the same coupon
// lands on the same shard and is read back in the order it was published.

const { KinesisClient, PutRecordCommand } = require('@aws-sdk/client-kinesis');

const STREAM_NAME = process.env.STREAM_NAME || 'coupons';

// The fields of the published message, in order (t5_sample_stream_message.json)
const MESSAGE_FIELDS = [
  'event_id',
  'event_type',
  'coupon_id',
  'title',
  'description',
  'coupon_code',
  'start_date',
  'end_date',
];
const REQUIRED_FIELDS = ['event_id', 'event_type', 'coupon_id'];

function getEndpoint() {
  if (process.env.AWS_ENDPOINT_URL) return process.env.AWS_ENDPOINT_URL;
  if (process.env.LOCALSTACK_HOSTNAME) {
    return `http://${process.env.LOCALSTACK_HOSTNAME}:${process.env.EDGE_PORT || 4566}`;
  }
  return undefined;
}

const kinesis = new KinesisClient({ endpoint: getEndpoint() });

function response(statusCode, body) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

function parseBody(event) {
  // API Gateway sends the body as a string; a direct test event may be the
  // coupon event itself.
  if (!event) return {};
  if (event.body === undefined) return event;
  if (event.body === null || event.body === '') return {};
  if (typeof event.body === 'object') return event.body;
  return JSON.parse(event.body);
}

// Builds the stream message from the incoming event
function buildMessage(input) {
  const message = {};
  for (const field of MESSAGE_FIELDS) {
    if (input[field] !== undefined) message[field] = input[field];
  }
  return message;
}

exports.handler = async function(event) {
  let input;
  try {
    input = parseBody(event);
  } catch (err) {
    return response(400, { message: 'Request body must be valid JSON' });
  }

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return response(400, { message: 'Request body must be a JSON object' });
  }

  const missing = REQUIRED_FIELDS.filter((f) => typeof input[f] !== 'string' || !input[f]);
  if (missing.length > 0) {
    return response(400, { message: `Missing required field(s): ${missing.join(', ')}` });
  }

  const message = buildMessage(input);

  try {
    const result = await kinesis.send(new PutRecordCommand({
      StreamName: STREAM_NAME,
      PartitionKey: message.coupon_id,
      Data: Buffer.from(JSON.stringify(message)),
    }));

    return response(200, {
      status: 'success',
      shardId: result.ShardId,
      sequenceNumber: result.SequenceNumber,
    });
  } catch (err) {
    console.error('Error publishing coupon event to Kinesis', err);
    return response(500, { message: 'Could not publish coupon event' });
  }
};

exports.buildMessage = buildMessage;

// coupons_notification_sender
// POST /coupons/notification_sender
//
// Receives coupon information from API Gateway
// (samples/t5_sample_notification_input_event.json) and publishes a
// notification to the "coupons" SNS topic. SNS then delivers it to every
// subscriber of the topic (email only, enforced by the topic policy).
//
// Subject: "A new coupon is available"
// Message: samples/t5_sample_notification_message.txt with the coupon's
//          code, title and description filled in.

const { SNSClient, PublishCommand } = require('@aws-sdk/client-sns');

const TOPIC_ARN = process.env.TOPIC_ARN || 'arn:aws:sns:us-east-1:000000000000:coupons';
const SUBJECT = 'A new coupon is available';

// Same text as samples/t5_sample_notification_message.txt
const MESSAGE_TEMPLATE = [
  'Dear customer,',
  '',
  'We are glad to inform you that a new coupon is available in our system:',
  'Coupon code: <coupon-code>',
  'Title: <title>',
  'Description: <description>',
  '',
  'Enjoy,',
  'Ideal Trip Team',
].join('\n');

const REQUIRED_FIELDS = ['coupon_id', 'coupon_code', 'title', 'description'];

function getEndpoint() {
  if (process.env.AWS_ENDPOINT_URL) return process.env.AWS_ENDPOINT_URL;
  if (process.env.LOCALSTACK_HOSTNAME) {
    return `http://${process.env.LOCALSTACK_HOSTNAME}:${process.env.EDGE_PORT || 4566}`;
  }
  return undefined;
}

const sns = new SNSClient({ endpoint: getEndpoint() });

function response(statusCode, body) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

function parseBody(event) {
  if (!event) return {};
  if (event.body === undefined) return event;
  if (event.body === null || event.body === '') return {};
  if (typeof event.body === 'object') return event.body;
  return JSON.parse(event.body);
}

// Fills the template. A function is used as the replacement so that "$"
// characters in coupon text are copied as they are.
function buildMessage(coupon) {
  return MESSAGE_TEMPLATE
    .replace('<coupon-code>', () => coupon.coupon_code)
    .replace('<title>', () => coupon.title)
    .replace('<description>', () => coupon.description);
}

exports.handler = async function(event) {
  let coupon;
  try {
    coupon = parseBody(event);
  } catch (err) {
    return response(400, { message: 'Request body must be valid JSON' });
  }

  if (!coupon || typeof coupon !== 'object' || Array.isArray(coupon)) {
    return response(400, { message: 'Request body must be a JSON object' });
  }

  const missing = REQUIRED_FIELDS.filter((f) => typeof coupon[f] !== 'string' || !coupon[f]);
  if (missing.length > 0) {
    return response(400, { message: `Missing required field(s): ${missing.join(', ')}` });
  }

  try {
    const result = await sns.send(new PublishCommand({
      TopicArn: TOPIC_ARN,
      Subject: SUBJECT,
      Message: buildMessage(coupon),
      MessageAttributes: {
        event_type: { DataType: 'String', StringValue: coupon.event_type || 'coupon_created' },
        coupon_id: { DataType: 'String', StringValue: coupon.coupon_id },
      },
    }));

    return response(200, { status: 'success', messageId: result.MessageId });
  } catch (err) {
    console.error('Error publishing notification to SNS', err);
    return response(500, { message: 'Could not send notification' });
  }
};

exports.buildMessage = buildMessage;

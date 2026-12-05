#!/bin/bash
# Adds the topic policy (scripts/t5_coupons_topic_policy.json) to the
# "coupons" SNS topic, then subscribes an email address to it.
#
# The policy:
#   - lets the account manage the topic (attributes, subscriptions, publish)
#   - lets the Lambda role (coupons_production_role) publish notifications
#   - DENIES every subscription whose protocol is not "email", so http,
#     https, sms, sqs, lambda, etc. can't be added. A Deny always wins over
#     any Allow.
#
# EMAIL can be changed:  EMAIL=you@example.com bash scripts/t5_add_policy_to_coupons_topic.sh

REGION="us-east-1"
LOCALSTACK="http://localhost:4566"
TOPIC_ARN="arn:aws:sns:us-east-1:000000000000:coupons"
EMAIL="${EMAIL:-customer@example.com}"

# Run from the project root no matter where the script is called from
cd "$(dirname "$0")/.." || exit 1

echo "Adding policy to topic: email subscriptions only, Lambda can publish"
lstk aws sns set-topic-attributes \
  --topic-arn $TOPIC_ARN \
  --attribute-name Policy \
  --attribute-value file://scripts/t5_coupons_topic_policy.json \
  --endpoint-url $LOCALSTACK \
  --region $REGION || { echo "Failed to add topic policy"; exit 1; }

echo "Current topic policy:"
lstk aws sns get-topic-attributes \
  --topic-arn $TOPIC_ARN \
  --query Attributes.Policy \
  --output text \
  --endpoint-url $LOCALSTACK \
  --region $REGION

echo "Subscribing $EMAIL to the topic (protocol: email)"
lstk aws sns subscribe \
  --topic-arn $TOPIC_ARN \
  --protocol email \
  --notification-endpoint "$EMAIL" \
  --endpoint-url $LOCALSTACK \
  --region $REGION

lstk aws sns list-subscriptions-by-topic \
  --topic-arn $TOPIC_ARN \
  --query "Subscriptions[].{Protocol:Protocol,Endpoint:Endpoint}" \
  --endpoint-url $LOCALSTACK \
  --region $REGION

echo "Topic policy ready"

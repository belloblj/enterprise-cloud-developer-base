#!/bin/bash
# Creates the "coupons" SNS topic in LocalStack.
# Its ARN is arn:aws:sns:us-east-1:000000000000:coupons (000000000000 is
# LocalStack's account id). The topic policy and the email subscription are
# added by t5_add_policy_to_coupons_topic.sh.

REGION="us-east-1"
LOCALSTACK="http://localhost:4566"
TOPIC_NAME="coupons"

echo "Creating SNS topic: $TOPIC_NAME"
TOPIC_ARN=$(lstk aws sns create-topic \
  --name $TOPIC_NAME \
  --query TopicArn \
  --output text \
  --endpoint-url $LOCALSTACK \
  --region $REGION) || { echo "Failed to create topic"; exit 1; }

echo "TOPIC_ARN=$TOPIC_ARN"
echo "Topic ready"

#!/bin/bash
# Creates the "coupons" Kinesis data stream in LocalStack with 5 shards.
#
# Capacity: each shard takes up to 1 MB/s or 1,000 records/s of writes and
# serves up to 2 MB/s of reads, so 5 shards give the stream 5 MB/s
# (5,000 records/s) in and 10 MB/s out. Records are spread over the shards by
# partition key (the coupon_id).

REGION="us-east-1"
LOCALSTACK="http://localhost:4566"
STREAM_NAME="coupons"
SHARD_COUNT=5

echo "Creating Kinesis stream: $STREAM_NAME ($SHARD_COUNT shards)"
lstk aws kinesis create-stream \
  --stream-name $STREAM_NAME \
  --shard-count $SHARD_COUNT \
  --endpoint-url $LOCALSTACK \
  --region $REGION || echo "Stream already exists, continuing..."

echo "Waiting for the stream to become active"
lstk aws kinesis wait stream-exists \
  --stream-name $STREAM_NAME \
  --endpoint-url $LOCALSTACK \
  --region $REGION

lstk aws kinesis describe-stream-summary \
  --stream-name $STREAM_NAME \
  --query "StreamDescriptionSummary.{Name:StreamName,Status:StreamStatus,Shards:OpenShardCount,Mode:StreamModeDetails.StreamMode,Arn:StreamARN}" \
  --endpoint-url $LOCALSTACK \
  --region $REGION

echo "Stream ready"

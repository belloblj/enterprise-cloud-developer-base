#!/bin/bash
# Adds the Part 5 routes to the existing "coupons" REST API (id in api_id.txt):
#   POST /coupons/event_publisher      -> coupons_event_publisher
#        (publishes the coupon event to the "coupons" Kinesis stream)
#   POST /coupons/notification_sender  -> coupons_notification_sender
#        (sends a "new coupon" notification through the "coupons" SNS topic)
# Uses the AWS_PROXY (Lambda proxy) integration, like the other endpoints,
# so the request body reaches the functions.
# Safe to run more than once.

REGION="us-east-1"
LOCALSTACK="http://localhost:4566"
ACCOUNT_ID="000000000000"
STAGE="dev"

function fail() {
  echo "$1"
  exit 1
}

# Run from the project root no matter where the script is called from
cd "$(dirname "$0")/.." || exit 1

[ -f api_id.txt ] || fail "api_id.txt not found - run scripts/t1_provision_coupons_endpoint.sh first"
API_ID=$(tr -d '[:space:]' < api_id.txt)
echo "API_ID=$API_ID"

function resource_id() {
  lstk aws apigateway get-resources \
    --rest-api-id $API_ID \
    --query "items[?path=='$1'].id | [0]" \
    --output text \
    --endpoint-url $LOCALSTACK \
    --region $REGION
}

# Creates a resource under a parent if it doesn't exist yet, prints its id
function ensure_resource() {
  local PATH_FULL=$1 PARENT_ID=$2 PART=$3
  local ID
  ID=$(resource_id "$PATH_FULL")
  if [ -z "$ID" ] || [ "$ID" = "None" ]; then
    ID=$(lstk aws apigateway create-resource \
      --rest-api-id $API_ID \
      --parent-id $PARENT_ID \
      --path-part "$PART" \
      --query 'id' --output text \
      --endpoint-url $LOCALSTACK \
      --region $REGION)
  fi
  echo "$ID"
}

ROOT_ID=$(resource_id "/")
COUPONS_ID=$(ensure_resource "/coupons" "$ROOT_ID" "coupons")
PUBLISHER_ID=$(ensure_resource "/coupons/event_publisher" "$COUPONS_ID" "event_publisher")
NOTIFICATION_ID=$(ensure_resource "/coupons/notification_sender" "$COUPONS_ID" "notification_sender")
echo "PUBLISHER_ID=$PUBLISHER_ID  NOTIFICATION_ID=$NOTIFICATION_ID"

function add_method() {
  local METHOD=$1 RESOURCE_ID=$2 RESOURCE_PATH=$3 FUNCTION_NAME=$4
  local FUNCTION_ARN="arn:aws:lambda:$REGION:$ACCOUNT_ID:function:$FUNCTION_NAME"

  echo "Adding $METHOD $RESOURCE_PATH -> $FUNCTION_NAME"

  lstk aws apigateway put-method \
    --rest-api-id $API_ID \
    --resource-id $RESOURCE_ID \
    --http-method $METHOD \
    --authorization-type NONE \
    --endpoint-url $LOCALSTACK \
    --region $REGION > /dev/null 2>&1 || echo "Method already exists, continuing..."

  lstk aws apigateway put-integration \
    --rest-api-id $API_ID \
    --resource-id $RESOURCE_ID \
    --http-method $METHOD \
    --type AWS_PROXY \
    --integration-http-method POST \
    --uri arn:aws:apigateway:$REGION:lambda:path/2015-03-31/functions/$FUNCTION_ARN/invocations \
    --endpoint-url $LOCALSTACK \
    --region $REGION > /dev/null

  lstk aws lambda add-permission \
    --function-name $FUNCTION_NAME \
    --statement-id apigateway-$METHOD-$FUNCTION_NAME \
    --action lambda:InvokeFunction \
    --principal apigateway.amazonaws.com \
    --source-arn "arn:aws:execute-api:$REGION:$ACCOUNT_ID:$API_ID/*/$METHOD$RESOURCE_PATH" \
    --endpoint-url $LOCALSTACK \
    --region $REGION > /dev/null 2>&1 || echo "Permission already exists, continuing..."
}

add_method POST "$PUBLISHER_ID" "/coupons/event_publisher" coupons_event_publisher
add_method POST "$NOTIFICATION_ID" "/coupons/notification_sender" coupons_notification_sender

lstk aws apigateway create-deployment \
  --rest-api-id $API_ID \
  --stage-name $STAGE \
  --endpoint-url $LOCALSTACK \
  --region $REGION > /dev/null

echo "API deployed successfully"
echo "Test URLs:"
echo "POST http://localhost:4566/restapis/$API_ID/$STAGE/_user_request_/coupons/event_publisher"
echo "POST http://localhost:4566/restapis/$API_ID/$STAGE/_user_request_/coupons/notification_sender"

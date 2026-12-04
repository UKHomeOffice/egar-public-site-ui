#!/bin/sh
set -eu

: "${AMG_SQS_QUEUE_NAME:?Set AMG_SQS_QUEUE_NAME}"
: "${S3_DOCUMENT_BUCKET_NAME:?Set S3_DOCUMENT_BUCKET_NAME}"
: "${CDLZ_BUCKET_NAME:?Set CDLZ_BUCKET_NAME}"
: "${SQS_QUEUE_NAME:?Set SQS_QUEUE_NAME}"
: "${AWS_DEFAULT_REGION:?Set AWS_DEFAULT_REGION}"
: "${LOCALSTACK_ENDPOINT_URL:?Set LOCALSTACK_ENDPOINT_URL}"

for bucket in "$S3_DOCUMENT_BUCKET_NAME" "$CDLZ_BUCKET_NAME"; do
  if ! awslocal --endpoint-url "$LOCALSTACK_ENDPOINT_URL" s3api head-bucket \
    --bucket "$bucket" 2>/dev/null; then
    awslocal --endpoint-url "$LOCALSTACK_ENDPOINT_URL" s3api create-bucket \
      --bucket "$bucket" \
      --create-bucket-configuration "LocationConstraint=$AWS_DEFAULT_REGION" >/dev/null
  fi
done

for queue in "$SQS_QUEUE_NAME" "${AMG_SQS_QUEUE_NAME}-dlq" "$AMG_SQS_QUEUE_NAME"; do
  awslocal --endpoint-url "$LOCALSTACK_ENDPOINT_URL" sqs create-queue --queue-name "$queue" >/dev/null
done

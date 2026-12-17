set -eu
a() { aws --endpoint-url "$AWS_ENDPOINT" "$@"; }
until a s3api list-buckets >/dev/null; do sleep 2; done
a s3api head-bucket --bucket "$BUCKET" || a s3api create-bucket --bucket "$BUCKET"
a s3api put-bucket-versioning --bucket "$BUCKET" --versioning-configuration Status=Enabled
# The web front end uploads straight to the presigned URL from the browser, which needs CORS.
printf '{"CORSRules":[{"AllowedOrigins":["http://localhost:15173","http://127.0.0.1:15173"],"AllowedMethods":["GET","PUT","HEAD"],"AllowedHeaders":["*"],"ExposeHeaders":["ETag"],"MaxAgeSeconds":3000}]}' > /tmp/cors.json
a s3api put-bucket-cors --bucket "$BUCKET" --cors-configuration file:///tmp/cors.json
for name in import sync; do
  dlq=$(a sqs create-queue --queue-name "$name-dlq" --query QueueUrl --output text)
  arn=$(a sqs get-queue-attributes --queue-url "$dlq" --attribute-names QueueArn --query Attributes.QueueArn --output text)
  printf '{"RedrivePolicy":"{\\"deadLetterTargetArn\\":\\"%s\\",\\"maxReceiveCount\\":\\"5\\"}"}' "$arn" > /tmp/redrive.json
  a sqs create-queue --queue-name "$name" --attributes file:///tmp/redrive.json
done

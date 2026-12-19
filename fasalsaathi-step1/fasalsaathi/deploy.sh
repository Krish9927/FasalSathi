#!/usr/bin/env bash
# Deploys backend (SAM) and frontend (S3 + CloudFront). Run from the project root.
set -euo pipefail

STACK="${STACK:-fasalsaathi}"
REGION="${AWS_REGION:-us-east-1}"

echo "==> Building and deploying backend ($STACK, $REGION)"
sam build
sam deploy \
  --stack-name "$STACK" \
  --region "$REGION" \
  --resolve-s3 \
  --capabilities CAPABILITY_IAM \
  --no-confirm-changeset \
  --no-fail-on-empty-changeset

out() {
  aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}
API_URL="$(out ApiUrl)"
BUCKET="$(out BucketName)"
DIST_ID="$(out DistributionId)"
SITE_URL="$(out SiteUrl)"

echo "==> Building frontend (API: $API_URL)"
(cd frontend && npm ci --no-audit --no-fund && VITE_API_URL="$API_URL" npm run build)

echo "==> Uploading to s3://$BUCKET"
aws s3 sync frontend/dist "s3://$BUCKET" --delete --region "$REGION"
aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths '/*' >/dev/null

echo
echo "Live:   $SITE_URL"
echo "Health: $API_URL/health"

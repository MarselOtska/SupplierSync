# Floci rehearsal only. infra/floci-aws.sh copies this next to a copy of main.tf
# in infra/aws/.floci, so real AWS runs never see these endpoints or this state.
provider "aws" {
  region                      = var.region
  access_key                  = "test"
  secret_key                  = "test"
  skip_credentials_validation = true
  skip_requesting_account_id  = true
  skip_metadata_api_check     = true
  s3_use_path_style           = true
  endpoints {
    autoscaling = "http://localhost:14566"
    cloudwatch  = "http://localhost:14566"
    ec2         = "http://localhost:14566"
    ecr         = "http://localhost:14566"
    eks         = "http://localhost:14566"
    iam         = "http://localhost:14566"
    kms         = "http://localhost:14566"
    logs        = "http://localhost:14566"
    rds         = "http://localhost:14566"
    s3          = "http://localhost:14566"
    secretsmanager = "http://localhost:14566"
    sqs         = "http://localhost:14566"
    sts         = "http://localhost:14566"
  }
}

# Floci's caller identity is the account root, which EKS access entries reject.
module "eks" {
  enable_cluster_creator_admin_permissions = false
}

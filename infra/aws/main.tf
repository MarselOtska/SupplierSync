terraform {
  required_version = ">= 1.8"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 5.95" }
  }
}
variable "region" { default = "us-east-1" }
variable "cluster_version" { type = string }
variable "name" { default = "suppliersync-demo" }
provider "aws" { region = var.region }
data "aws_availability_zones" "available" { state = "available" }
data "aws_caller_identity" "current" {}
module "vpc" {
  source               = "terraform-aws-modules/vpc/aws"
  version              = "5.21.0"
  name                 = var.name
  cidr                 = "10.86.0.0/16"
  azs                  = slice(data.aws_availability_zones.available.names, 0, 2)
  private_subnets      = ["10.86.0.0/20", "10.86.16.0/20"]
  public_subnets       = ["10.86.32.0/24", "10.86.33.0/24"]
  enable_nat_gateway   = true
  single_nat_gateway   = true
  enable_dns_hostnames = true
}
variable "operator_cidr" { type = string }
module "eks" {
  source                                   = "terraform-aws-modules/eks/aws"
  version                                  = "21.30.2"
  cluster_name                             = var.name
  cluster_version                          = var.cluster_version
  vpc_id                                   = module.vpc.vpc_id
  subnet_ids                               = module.vpc.private_subnets
  cluster_endpoint_public_access           = true
  cluster_endpoint_public_access_cidrs     = [var.operator_cidr]
  cluster_endpoint_private_access          = true
  enable_cluster_creator_admin_permissions = true
  enable_irsa                              = true
  eks_managed_node_groups                  = { demo = { instance_types = ["t3.medium"], min_size = 1, max_size = 2, desired_size = 1 } }
}
resource "aws_s3_bucket" "feeds" {
  bucket_prefix = "suppliersync-feeds-"
  force_destroy = true
}
resource "aws_s3_bucket_versioning" "feeds" {
  bucket = aws_s3_bucket.feeds.id
  versioning_configuration { status = "Enabled" }
}
resource "aws_sqs_queue" "dead" {
  for_each                  = toset(["import", "sync"])
  name                      = "${var.name}-${each.key}-dlq"
  message_retention_seconds = 1209600
}
resource "aws_sqs_queue" "work" {
  for_each                   = aws_sqs_queue.dead
  name                       = "${var.name}-${each.key}"
  visibility_timeout_seconds = 120
  redrive_policy             = jsonencode({ deadLetterTargetArn = each.value.arn, maxReceiveCount = 5 })
}
resource "aws_ecr_repository" "app" {
  for_each     = toset(["api", "worker"])
  name         = "${var.name}/${each.key}"
  force_delete = true
}
resource "aws_db_subnet_group" "db" {
  name       = var.name
  subnet_ids = module.vpc.private_subnets
}
resource "aws_security_group" "db" {
  name   = var.name
  vpc_id = module.vpc.vpc_id
  ingress {
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [module.eks.node_security_group_id]
  }
}
resource "aws_db_instance" "db" {
  identifier                  = var.name
  engine                      = "postgres"
  instance_class              = "db.t4g.micro"
  allocated_storage           = 20
  db_name                     = "suppliersync"
  username                    = "supplieradmin"
  manage_master_user_password = true
  storage_encrypted           = true
  db_subnet_group_name        = aws_db_subnet_group.db.name
  vpc_security_group_ids      = [aws_security_group.db.id]
  skip_final_snapshot         = true
}
resource "aws_iam_role" "service" {
  for_each = aws_ecr_repository.app
  name     = "${var.name}-${each.key}"
  assume_role_policy = jsonencode({ Version = "2012-10-17", Statement = [{
    Effect = "Allow", Principal = { Federated = module.eks.oidc_provider_arn }, Action = "sts:AssumeRoleWithWebIdentity",
    Condition = { StringEquals = {
      "${module.eks.oidc_provider}:aud" = "sts.amazonaws.com",
      "${module.eks.oidc_provider}:sub" = "system:serviceaccount:suppliersync:suppliersync-${each.key}"
    } }
  }] })
}
resource "aws_iam_role_policy" "service" {
  for_each = aws_iam_role.service
  role     = each.value.id
  policy = jsonencode({ Version = "2012-10-17", Statement = concat([
    { Effect = "Allow", Action = ["s3:GetObject", "s3:GetObjectVersion", "s3:PutObject"], Resource = ["${aws_s3_bucket.feeds.arn}/demo/*"] }
    ], each.key == "worker" ? [
    { Effect = "Allow", Action = ["sqs:GetQueueAttributes", "sqs:SendMessage", "sqs:ReceiveMessage", "sqs:ChangeMessageVisibility", "sqs:DeleteMessage"], Resource = values(aws_sqs_queue.work)[*].arn },
    { Effect = "Allow", Action = ["sqs:GetQueueAttributes"], Resource = values(aws_sqs_queue.dead)[*].arn }
  ] : []) })
}
output "bucket" { value = aws_s3_bucket.feeds.id }
output "queues" { value = { for k, v in aws_sqs_queue.work : k => v.url } }
output "roles" { value = { for k, v in aws_iam_role.service : k => v.arn } }
output "images" { value = { for k, v in aws_ecr_repository.app : k => v.repository_url } }
output "database_endpoint" { value = aws_db_instance.db.address }

resource "aws_cloudwatch_dashboard" "queues" {
  dashboard_name = "${var.name}-queues"
  dashboard_body = jsonencode({ widgets = [
    { type = "metric", x = 0, y = 0, width = 12, height = 6, properties = {
      title   = "Oldest visible message (seconds)", view = "timeSeries", region = var.region, period = 60, stat = "Maximum",
      metrics = [for q in aws_sqs_queue.work : ["AWS/SQS", "ApproximateAgeOfOldestMessage", "QueueName", q.name]]
    } },
    { type = "metric", x = 12, y = 0, width = 12, height = 6, properties = {
      title   = "Visible dead letters", view = "timeSeries", region = var.region, period = 60, stat = "Maximum",
      metrics = [for q in aws_sqs_queue.dead : ["AWS/SQS", "ApproximateNumberOfMessagesVisible", "QueueName", q.name]]
    } }
  ] })
}

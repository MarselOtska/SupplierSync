# Disposable AWS deployment

Use a sandbox account with an authenticated AWS CLI, private Terraform state, Docker buildx, kubectl and Helm. Each apply incurs charges, including EKS, NAT, managed nodes and RDS. The demo Terraform intentionally permits deletion of its bucket, repositories and database. Never point it at customer data.

From infra/aws, set TF_VAR_cluster_version to a currently supported EKS minor and TF_VAR_operator_cidr to the operator's public IP with /32. Run terraform init, terraform plan and terraform apply. The VPC uses two zones. The private API endpoint remains reachable by nodes. The public endpoint permits the operator CIDR.

1. Use aws eks update-kubeconfig with the cluster name and selected region. Create namespace suppliersync. Authenticate Docker to the ECR registry with aws ecr get-login-password piped to docker login --password-stdin.
2. From the repository root, build and push the two Dockerfile targets with docker buildx build --platform linux/amd64 --build-arg SERVICE=Api (or Worker), tagging the matching ECR output with an immutable release tag. Supply --push.
3. Use terraform outputs for BUCKET, IMPORT_QUEUE, SYNC_QUEUE and the database hostname. Create a protected environment file with those values, AWS_REGION, TENANT=demo, STOREFRONT=http://suppliersync-api:8080, a randomly generated API_TOKEN, and DATABASE containing the RDS user/password from its managed Secrets Manager secret. Use Npgsql SSL Mode=VerifyFull with the AWS RDS CA bundle mounted in both containers. Omit emulator endpoints and static AWS credentials. Configure OTEL_EXPORTER_OTLP_ENDPOINT for a reachable OTLP collector.
4. Create the suppliersync-env Secret in the namespace from the environment file. Install infra/chart with helm upgrade --install suppliersync, setting apiImage, workerImage, roles.api and roles.worker from the outputs. Store the RDS CA in a ConfigMap with key global-bundle.pem, set the chart value rdsCaConfigMap to its name, and set Root Certificate=/etc/suppliersync/ca/global-bundle.pem. The workload service accounts assume distinct roles using IRSA.
5. Forward service/suppliersync-api to port 15080 and run tests/demo.py 200 with the configured API_TOKEN, then run the full feed. Check signed uploads, versioned downloads, SQS retries and redrive against the real account. Use a dedicated demo tenant for fault injection.
6. Remove the release before terraform destroy. Confirm deletion of the cluster, NAT gateway, RDS, ECR repositories, SQS queues and versioned bucket. Protect state and remove the temporary environment file.

## Floci rehearsal

Before spending money on a real account, the same main.tf can be applied to Floci 2.6.0. infra/floci-aws.sh copies main.tf next to infra/aws/floci/provider_override.tf in infra/aws/.floci, so the emulator endpoints and state never touch a real deployment.

```sh
infra/floci-aws.sh up        # Floci with Docker access, tofu apply, push images, helm install, smoke import
infra/floci-aws.sh destroy   # tofu destroy; rerun once if the VPC waiter stalls
```

compose.floci-docker.yaml mounts the Docker socket into Floci so it can run EKS as a k3s container, RDS as a PostgreSQL container and ECR as a registry container. That gives Floci control of the host Docker daemon, which is why it is opt-in and not part of compose.yaml.

What the rehearsal proves: the 68 resources plan and apply, including the VPC and EKS modules, IRSA roles, managed RDS master password, versioned bucket, queues with redrive policies, ECR and the CloudWatch dashboard. Pods pull the ECR URIs, store data in the RDS instance and use the Terraform-created bucket and queues.

What it does not prove, and how the rehearsal differs:

- The override disables enable_cluster_creator_admin_permissions. Floci's caller is the account root, and CreateAccessEntry rejects it with "principalArn must identify an IAM principal".
- Floci's k3s does not accept aws eks get-token, so the script uses the k3s admin kubeconfig. Real IAM authentication and access entries remain untested.
- Pods use static test keys, not IRSA. The role ARNs are annotated, but Floci does not enforce IAM policies, so least-privilege is still unverified.
- Images are pushed to Floci's backing registry on 127.0.0.1:5100 because Docker only allows plain HTTP to loopback registries. ECR lists them, and k3s pulls the ECR URI through Floci's mirror.
- RDS has no TLS, so the RDS CA path is not exercised.

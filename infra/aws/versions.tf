terraform {
  required_version = ">= 1.9.0"

  # State lives in a small bucket in the Lurking Walrus account.
  # Its name starts with `portfolio-site-` on purpose: that is the prefix the
  # `portfolio-site-github-deploy` role is allowed to touch, so CI can read and
  # lock this state without any permission outside the app's own prefix. The
  # bucket is created once by the owner (docs/setup/deployment.md, step 2);
  # OpenTofu does not manage its own state bucket.
  backend "s3" {
    # `bucket` is passed by aws-deploy.yml (-backend-config): its name ends in the
    # account id, which stays out of this public repository.
    key          = "static/portfolio-site.tfstate"
    region       = "us-west-2"
    encrypt      = true
    use_lockfile = true
  }

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.0"
    }
  }
}

locals {
  account_id = var.account_id

  default_tags = {
    # `Application` is the tag the deploy role's CloudFront statements key on
    # (aws:RequestTag/Application, aws:ResourceTag/Application).
    Application = "portfolio-site"
    Environment = "production"
    ManagedBy   = "OpenTofu"
    Portfolio   = "Lurking-Walrus"
    Project     = "portfolio-site"
  }
}

provider "aws" {
  region              = "us-west-2"
  allowed_account_ids = [local.account_id]

  default_tags {
    tags = local.default_tags
  }
}

# CloudFront only accepts ACM certificates issued in us-east-1.
provider "aws" {
  alias               = "us_east_1"
  region              = "us-east-1"
  allowed_account_ids = [local.account_id]

  default_tags {
    tags = local.default_tags
  }
}

# DNS only. Reads CLOUDFLARE_API_TOKEN from the environment; the workflow maps
# the DNS-edit-only org secret CLOUDFLARE_DNS_API_TOKEN onto it. The zone id
# is passed in rather than looked up, so the token needs no Zone:Read.
provider "cloudflare" {}

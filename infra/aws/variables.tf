variable "account_id" {
  description = "AWS account this stack may touch. Set from the AWS_ACCOUNT_ID repository secret, never committed: this repository is public."
  type        = string

  validation {
    condition     = can(regex("^[0-9]{12}$", var.account_id))
    error_message = "account_id must be a 12-digit AWS account id."
  }
}

variable "domain_name" {
  description = "Canonical production host. www.<domain_name> is served too and 301s here."
  type        = string
  default     = "akaiserauer.com"
}

variable "cloudflare_zone_id" {
  description = "Cloudflare zone id of domain_name. Public, not a secret; set as the CLOUDFLARE_ZONE_ID Actions variable."
  type        = string
}

variable "legacy_domain_name" {
  description = "Previous domain. It and www.<legacy_domain_name> are aliases that 301 to domain_name."
  type        = string
  default     = "andrewkaiserauer.com"
}

variable "cloudflare_legacy_zone_id" {
  description = "Cloudflare zone id of legacy_domain_name. Set as the CLOUDFLARE_LEGACY_ZONE_ID Actions variable."
  type        = string
}

variable "create_dns_records" {
  description = <<-EOT
    Create the DNS-only CNAMEs that point domain_name, the legacy domain and their www hosts at CloudFront.
    Keep false until the Worker custom domains and routes (both zones) are removed: while
    they exist Cloudflare refuses a second record on the same name. The ACM
    validation records are created regardless, since they sit on other names.
  EOT
  type        = bool
  default     = false
}

variable "domain_name" {
  description = "Canonical production host. www.<domain_name> is served too and 301s here."
  type        = string
  default     = "akaiserauer.com"
}

variable "cloudflare_zone_id" {
  description = "Cloudflare zone id of domain_name. Public, not a secret; set as the CLOUDFLARE_ZONE_ID Actions variable."
  type        = string
}

variable "create_dns_records" {
  description = <<-EOT
    Create the DNS-only CNAMEs that point domain_name and www at CloudFront.
    Keep false until the Cloudflare Worker's custom domains are removed: while
    they exist Cloudflare refuses a second record on the same name. The ACM
    validation records are created regardless, since they sit on other names.
  EOT
  type        = bool
  default     = false
}

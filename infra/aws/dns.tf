# Certificate for the custom domains. CloudFront needs it in us-east-1.
resource "aws_acm_certificate" "site" {
  provider = aws.us_east_1

  domain_name               = var.domain_name
  subject_alternative_names = slice(local.all_aliases, 1, length(local.all_aliases))
  validation_method         = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

# DNS-only validation CNAMEs. They sit on _<hash>.<domain> names, so they never
# collide with the Worker's custom-domain records and can be created before the
# cutover. Each goes in the zone its hostname belongs to.
resource "cloudflare_dns_record" "acm_validation" {
  for_each = {
    for dvo in aws_acm_certificate.site.domain_validation_options : dvo.domain_name => {
      zone_id = local.zone_ids[dvo.domain_name]
      name    = trimsuffix(dvo.resource_record_name, ".")
      content = trimsuffix(dvo.resource_record_value, ".")
    }
  }

  zone_id = each.value.zone_id
  name    = each.value.name
  type    = "CNAME"
  content = each.value.content
  ttl     = 300
  proxied = false
  comment = "ACM validation for the portfolio-site CloudFront distribution (managed by OpenTofu)"
}

resource "aws_acm_certificate_validation" "site" {
  provider = aws.us_east_1

  certificate_arn         = aws_acm_certificate.site.arn
  validation_record_fqdns = [for r in cloudflare_dns_record.acm_validation : r.name]
}

# The cutover: DNS-only (grey cloud) CNAMEs, so traffic goes straight to
# CloudFront and Cloudflare proxies nothing. The apex CNAME works because
# Cloudflare flattens it. Gated by create_dns_records; see variables.tf.
resource "cloudflare_dns_record" "site" {
  for_each = var.create_dns_records ? toset(local.all_aliases) : toset([])

  zone_id = local.zone_ids[each.value]
  name    = each.value
  type    = "CNAME"
  content = aws_cloudfront_distribution.site.domain_name
  ttl     = 300
  proxied = false
  comment = "portfolio-site CloudFront distribution (managed by OpenTofu)"
}

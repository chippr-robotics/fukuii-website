variable "project_id" {
  description = "GCP Project ID"
  type        = string
}

variable "region" {
  description = "GCP region for resources"
  type        = string
  default     = "us-central1"
}

variable "service_name" {
  description = "Name of the Cloud Run service"
  type        = string
  default     = "fukuii-website"
}

variable "image_tag" {
  description = "Docker image tag to deploy"
  type        = string
  default     = "latest"
}

variable "container_port" {
  description = "Port the container listens on"
  type        = number
  default     = 8080
}

variable "min_instances" {
  description = "Minimum number of instances"
  type        = number
  default     = 0
}

variable "max_instances" {
  description = "Maximum number of instances"
  type        = number
  default     = 10
}

variable "cpu" {
  description = "CPU allocation for each instance"
  type        = string
  default     = "1"
}

variable "memory" {
  description = "Memory allocation for each instance"
  type        = string
  default     = "512Mi"
}

variable "issue_app_id" {
  description = "ID of the GitHub App that files reports from the website's form. Empty: the form points visitors to GitHub"
  type        = string
  default     = ""
}

variable "issue_app_key_secret" {
  description = "Secret Manager secret that holds the GitHub App's private key (PEM). Required with issue_app_id"
  type        = string
  default     = "fukuii-website-issue-app-key"
}

locals {
  issue_api = var.issue_app_id != ""
}

data "google_project" "this" {
  count = local.issue_api ? 1 : 0
}

# The service runs as the project's default compute service account, which needs to read the App's key.
resource "google_secret_manager_secret_iam_member" "issue_app_key" {
  count     = local.issue_api ? 1 : 0
  secret_id = var.issue_app_key_secret
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${data.google_project.this[0].number}-compute@developer.gserviceaccount.com"
}

# Cloud Run service for hosting the frontend
resource "google_cloud_run_v2_service" "fukuii_website" {
  name     = var.service_name
  location = var.region
  
  template {
    containers {
      image = "ghcr.io/chippr-robotics/fukuii-website:${var.image_tag}"
      
      ports {
        container_port = var.container_port
      }

      resources {
        limits = {
          cpu    = var.cpu
          memory = var.memory
        }
      }

      # The report form's credential (apps/frontend/server)
      dynamic "env" {
        for_each = local.issue_api ? [var.issue_app_id] : []
        content {
          name  = "GITHUB_APP_ID"
          value = env.value
        }
      }
      dynamic "env" {
        for_each = local.issue_api ? [var.issue_app_key_secret] : []
        content {
          name = "GITHUB_APP_PRIVATE_KEY"
          value_source {
            secret_key_ref {
              secret  = env.value
              version = "latest"
            }
          }
        }
      }

      # Startup probe to ensure the service is ready
      startup_probe {
        http_get {
          path = "/"
          port = var.container_port
        }
        initial_delay_seconds = 0
        timeout_seconds       = 1
        period_seconds        = 3
        failure_threshold     = 3
      }
    }

    scaling {
      min_instance_count = var.min_instances
      max_instance_count = var.max_instances
    }
  }

  traffic {
    type    = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST"
    percent = 100
  }

  # Allow unauthenticated access
  ingress = "INGRESS_TRAFFIC_ALL"

  depends_on = [google_secret_manager_secret_iam_member.issue_app_key]
}

# IAM policy to allow public access
resource "google_cloud_run_v2_service_iam_member" "public_access" {
  name     = google_cloud_run_v2_service.fukuii_website.name
  location = google_cloud_run_v2_service.fukuii_website.location
  role     = "roles/run.invoker"
  member   = "allUsers"
}

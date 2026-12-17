use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: String,
    pub version: String,
}

fn build_app_info(name: &str, version: &str) -> AppInfo {
    AppInfo {
        name: name.to_owned(),
        version: version.to_owned(),
    }
}

#[tauri::command]
pub fn get_app_info() -> AppInfo {
    build_app_info(env!("CARGO_PKG_NAME"), env!("CARGO_PKG_VERSION"))
}

#[cfg(test)]
mod tests {
    use super::build_app_info;

    #[test]
    fn app_info_fields_are_not_empty() {
        let app_info = build_app_info(env!("CARGO_PKG_NAME"), env!("CARGO_PKG_VERSION"));

        assert!(!app_info.name.trim().is_empty());
        assert!(!app_info.version.trim().is_empty());
    }
}

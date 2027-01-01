fn main() {
    #[cfg(target_os = "windows")]
    {
        if std::path::Path::new("assets/filli.ico").exists() {
            let mut res = winresource::WindowsResource::new();
            res.set_icon("assets/filli.ico");
            res.set("ProductName", "Filli");
            res.set("FileDescription", "Filli SQL Yöneticisi");
            res.set("LegalCopyright", "Copyright (c) 2026-2027 Hikmet Yurtseven");
            res.set("CompanyName", "Hikmet Yurtseven");
            if let Err(e) = res.compile() {
                println!("cargo:warning=Windows icon resource could not be embedded: {}", e);
            }
        }
    }
}

// Reads {"script","cwd","skills":[[path,name],...]} lines; prints the skill Codex's own detector picks, or null.
use std::collections::HashMap;
use std::io::{BufRead, Write};

use codex_skills::{detect_implicit_skill_invocation_for_command, ImplicitSkillLookup, SkillMetadata};
use codex_utils_absolute_path::AbsolutePathBuf;

struct Lookup(HashMap<AbsolutePathBuf, SkillMetadata>);

impl ImplicitSkillLookup for Lookup {
    fn implicit_skill_for_scripts_dir(&self, path: &AbsolutePathBuf) -> Option<&SkillMetadata> {
        self.0.values().find(|s| {
            AbsolutePathBuf::try_from(std::path::PathBuf::from(s.path_to_skills_md.to_string().trim_start_matches("file://")))
                .ok()
                .and_then(|doc| doc.parent())
                .map(|dir| dir.join("scripts"))
                .is_some_and(|scripts| &scripts == path)
        })
    }
    fn implicit_skill_for_doc_path(&self, path: &AbsolutePathBuf) -> Option<&SkillMetadata> {
        self.0.get(path)
    }
}

fn main() {
    let stdin = std::io::stdin();
    let mut out = std::io::stdout().lock();
    for line in stdin.lock().lines() {
        let line = line.unwrap();
        let v: serde_json::Value = serde_json::from_str(&line).unwrap();
        let mut map = HashMap::new();
        for pair in v["skills"].as_array().unwrap() {
            let path = pair[0].as_str().unwrap();
            let name = pair[1].as_str().unwrap();
            let Ok(abs) = AbsolutePathBuf::try_from(std::path::PathBuf::from(path)) else { continue };
            let abs = abs.canonicalize().unwrap_or(abs);
            map.insert(abs.clone(), SkillMetadata {
                name: name.to_string(),
                description: String::new(),
                short_description: None,
                interface: None,
                dependencies: None,
                policy: None,
                path_to_skills_md: abs.into(),
                scope: codex_protocol::protocol::SkillScope::User,
                plugin_id: None,
                remote_plugin_id: None,
            });
        }
        let cwd = AbsolutePathBuf::try_from(std::path::PathBuf::from(v["cwd"].as_str().unwrap())).unwrap();
        let hit = detect_implicit_skill_invocation_for_command(&Lookup(map), v["script"].as_str().unwrap(), &cwd);
        writeln!(out, "{}", serde_json::json!(hit.map(|s| s.name))).unwrap();
    }
}

#![windows_subsystem = "windows"]

use std::io::Read;

fn wait_for_parent_pipe<R: Read>(mut reader: R) {
    let mut buf = [0u8; 16];
    let _ = reader.read(&mut buf);
}

fn main() {
    // Ignore all CLI arguments passed to satisfy Discord's `executables[].arguments` matching.
    // Block at 0% CPU on the inherited stdin pipe from Electron.
    // Exits cleanly with status 0 when Electron writes a byte, closes stdin, crashes,
    // or if the binary is launched manually without an open stdin pipe.
    wait_for_parent_pipe(std::io::stdin());
}

#[cfg(test)]
mod tests {
    use super::wait_for_parent_pipe;
    use std::io::Cursor;

    #[test]
    fn exits_immediately_on_eof_or_single_byte() {
        wait_for_parent_pipe(Cursor::new(Vec::<u8>::new()));
        wait_for_parent_pipe(Cursor::new(vec![1_u8]));
    }
}

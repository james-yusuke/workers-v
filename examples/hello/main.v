module main

import workers

fn handler(_ workers.Request) workers.Response {
	return workers.text('Hello from V!')
}

fn main() {
	workers.serve(handler)
}

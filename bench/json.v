module main

import json2

struct Greeting {
	name string
}

fn main() {
	input := json2.decode[Greeting]('{"name":"Hello from V!"}') or { return }
	println(input.name)
}

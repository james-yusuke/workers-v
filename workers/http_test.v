module workers

struct Person {
	name string
}

fn test_headers_and_query() {
	req := Request{
		headers: {
			'x-id': '42'
		}
		query:   {
			'q': ['one', 'two']
		}
	}
	assert req.header('X-ID') == '42'
	assert req.header('missing') == ''
	assert req.param('q') == 'one'
	assert req.param('missing') == ''
}

fn test_json_and_responses() {
	res := json(Person{ name: '日本語 "V"' })
	assert res.headers['content-type'].starts_with('application/json')
	req := Request{ body: res.body }
	assert req.json[Person]()!.name == '日本語 "V"'
	assert text('ok').status == 200
	assert status(418, 'teapot').body == 'teapot'
}

fn test_malformed_json() {
	req := Request{ body: '{' }
	if _ := req.json[Person]() {
		assert false
	}
}

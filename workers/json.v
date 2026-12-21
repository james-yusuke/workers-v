module workers

import json2

pub fn (req Request) json[T]() !T {
	return json2.decode[T](req.body)
}

pub fn json[T](value T) Response {
	return Response{
		headers: {
			'content-type': 'application/json; charset=utf-8'
		}
		body:    json2.encode(value)
	}
}

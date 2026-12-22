
import { formatRFC7231, format } from 'date-fns';
import { LocalToolServer } from "@loom/lib-tools";

const GET_TIME_NAME = 'get';

const GET_TIME_DESC = `Return the current time in RFC7231 format and in the local time zone`.trim();

interface GetTimeParams {
}

export const registerGet = (server: LocalToolServer) => {
  server.addTool<GetTimeParams>(GET_TIME_NAME, GET_TIME_DESC, async () => {
    const time = new Date();
    const data = `${formatRFC7231(time)} (local time: ${format(time, 'HH:mm X')})`;
    return [{ type: 'data', mime: 'text/plain', data }];
  });
};

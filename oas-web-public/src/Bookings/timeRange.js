import moment from 'moment';

// An event's start time, and its end time when it has one: "18:30 – 20:30"
export const timeRange = ({ start_time, end_time }) => {
  const format = (time) => moment(time, "HH:mm:ss").format("HH:mm");
  if (!start_time) {
    return end_time ? `Until ${format(end_time)}` : "";
  }
  return end_time ? `${format(start_time)} – ${format(end_time)}` : format(start_time);
};

"""Where the phone is, the weather there and the way somewhere."""
from pack import Pack, arg
from shortcut import number, text

BY = arg('by', 'string', 'how to travel', values=['Driving', 'Walking', 'Transit', 'Biking'])
TO = arg('to', 'string', 'address or name of a place')


def make(only):
    p = Pack('places', 'Places', 'Location, weather and travel time', only)

    @p.command('location', 'read', 'Where the phone is, with address.')
    def _():
        here = p.do('getcurrentlocation', 'Current Location', Accuracy='HundredMeters')
        p.give_fields(latitude=number(here.prop('Latitude')), longitude=number(here.prop('Longitude')), address=here)

    def weather(w):
        return {'at': w.prop('Date').iso(), 'condition': w.prop('Condition'), 'temperature': w.prop('Temperature'), 'low': w.prop('Low'), 'high': w.prop('High'),
                'rain_chance': w.prop('Precipitation Chance'), 'rain': w.prop('Precipitation Amount'), 'wind': w.prop('Wind Speed')}

    @p.command('weather', 'read', 'The weather now where the phone is.')
    def _():
        p.give_fields(**weather(p.do('weather.currentconditions', 'Weather Conditions')))

    @p.command('weather.ahead', 'read', 'The weather ahead where the phone is.', arg('by', 'string', 'by hour or by day', values=['Hourly', 'Daily']))
    def _():
        p.give_list(p.do('weather.forecast', 'Weather Conditions', WFWeatherForecastType=p.arg('by')), weather)

    @p.command('travel-time', 'read', 'How long it takes from the phone to a place.', TO, BY)
    def _():
        p.give(p.do('gettraveltime', 'Travel Time', WFDestination=text(p.arg('to')), WFGetDirectionsActionMode=p.arg('by')))

    @p.command('distance', 'read', 'How far it is from the phone to a place, in a straight line.', TO)
    def _():
        p.give(p.do('getdistance', 'Distance', WFGetDistanceDestination=text(p.arg('to')), WFGetDirectionsActionMode='Direct', WFDistanceUnit='Kilometers'))

    @p.command('directions', 'change', 'Show the way to a place in Maps.', TO, BY, unlocked=True)
    def _():
        p.do('getdirections', WFDestination=text(p.arg('to')), WFGetDirectionsActionMode=p.arg('by'), WFGetDirectionsActionApp='Maps')
    return p

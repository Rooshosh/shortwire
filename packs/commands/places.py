"""Where the phone is, the weather there and the way somewhere."""
from pack import Pack, arg
from shortcut import number, text

BY = arg('by', 'string', 'how to travel', values=['Driving', 'Walking', 'Transit', 'Biking'])
TO = arg('to', 'string', 'address or name of a place')


def make(only):
    p = Pack('places', 'Places', 'Location, weather and travel time', only)

    @p.when_tapped
    def _():
        p.do('getcurrentlocation', 'Current Location', Accuracy='HundredMeters')

    def near(query, order='Relevance'):
        return p.do('searchlocalbusinesses', 'Places', WFSearchQuery=text(p.arg(query)), WFInput=p.do('getcurrentlocation', 'Current Location', Accuracy='HundredMeters'),
                    WFSearchSortOrder=order)

    def the_place():
        """The best hit for `to`. A name Maps does not know would end the run without an answer."""
        found = near('to')
        with p.if_(found, 'has no value'):
            p.fail('Maps does not know this place. Try a full address.')
        return p.do('getitemfromlist', 'Place', WFInput=found, WFItemSpecifier='First Item')

    @p.command('places.find', 'read', 'Places near the phone, the nearest first.', arg('text', 'string', 'such as pharmacy, or a name'))
    def _():
        p.give_list(near('text', 'Distance'), lambda one: {'name': one.prop('Name'), 'address': one, 'phone': one.prop('Phone Number')})

    @p.command('location', 'read', 'Where the phone is, with address.')
    def _():
        here = p.do('getcurrentlocation', 'Current Location', Accuracy='HundredMeters')
        p.give_fields(latitude=number(here.prop('Latitude')), longitude=number(here.prop('Longitude')), address=here)

    def weather(w, chance):
        return {'at': w.prop('Date').iso(), 'condition': w.prop('Condition'), 'temperature': w.prop('Temperature'), 'low': w.prop('Low'), 'high': w.prop('High'),
                'rain_chance': number(chance), 'rain': w.prop('Precipitation Amount'), 'wind': w.prop('Wind Speed')}

    @p.command('weather', 'read', 'The weather now where the phone is.')
    def _():
        now = p.do('weather.currentconditions', 'Weather Conditions')
        p.give_fields(**weather(now, now.prop('Precipitation Chance')))

    @p.command('weather.ahead', 'read', 'The weather ahead where the phone is.', arg('by', 'string', 'by hour or by day', values=['Hourly', 'Daily']))
    def _():
        p.give_list(p.do('weather.forecast', 'Weather Conditions', WFWeatherForecastType=p.arg('by')),
                    lambda w: weather(w, p.percent(w.prop('Precipitation Chance'))))     # 0.97 here, 97 above

    @p.command('travel-time', 'read', 'How long it takes from the phone to a place.', TO, BY)
    def _():
        p.give(p.do('gettraveltime', 'Travel Time', WFDestination=text(the_place()), WFGetDirectionsActionMode=p.arg('by')))

    @p.command('distance', 'read', 'How far it is from the phone to a place, in a straight line.', TO)
    def _():
        far = p.do('getdistance', 'Distance', WFGetDistanceDestination=text(the_place()), WFGetDirectionsActionMode='Direct', WFDistanceUnit='Kilometers')
        p.give_fields(kilometres=number(p.do('round', 'Rounded Number', WFInput=far, WFRoundTo='Tenths')))

    @p.command('directions', 'change', 'Show the way to a place in Maps.', TO, BY, unlocked=True)
    def _():
        p.do('getdirections', WFDestination=text(the_place()), WFGetDirectionsActionMode=p.arg('by'), WFGetDirectionsActionApp='Maps')
    return p
